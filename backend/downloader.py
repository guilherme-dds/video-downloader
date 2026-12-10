import os
import shutil
import tempfile

from flask import Flask, jsonify, request, send_file
from flask_cors import CORS
from yt_dlp import YoutubeDL
from yt_dlp.utils import DownloadError

app = Flask(__name__)
CORS(
    app,
    resources={r"/download": {"origins": "*"}},
    expose_headers=["Content-Disposition"],
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
COOKIE_FILE = os.path.join(BASE_DIR, "cookies.txt")

# Resoluções máximas aceitas para vídeo (altura em pixels)
VIDEO_QUALITIES = {"720": 720, "1080": 1080, "1440": 1440}
AUDIO_FORMATS = {"mp3", "wav"}
DEFAULT_QUALITY = "1080"


def build_video_options(height: int) -> dict:
    return {
        # Melhor vídeo até a altura pedida + melhor áudio; se não houver
        # streams separados, cai para o melhor arquivo único dentro do limite.
        "format": f"bv*[height<={height}]+ba/b[height<={height}]/b",
        # Na mesma resolução, prefere H.264/AAC (mais compatível em MP4).
        "format_sort": [f"res:{height}", "vcodec:h264", "acodec:m4a"],
        "merge_output_format": "mp4",
    }


def build_audio_options(audio_format: str) -> dict:
    postprocessor = {"key": "FFmpegExtractAudio", "preferredcodec": audio_format}
    if audio_format == "mp3":
        postprocessor["preferredquality"] = "192"
    return {"format": "bestaudio/best", "postprocessors": [postprocessor]}


@app.route("/download", methods=["POST"])
def post_video():
    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "Nenhum JSON recebido"}), 400

    url = (data.get("url") or "").strip()
    if not url:
        return jsonify({"error": "Informe a URL do vídeo"}), 400

    audio_format = data.get("audioFormat")
    quality = data.get("quality")

    if audio_format:
        if audio_format not in AUDIO_FORMATS:
            return jsonify({"error": f"Formato de áudio inválido: {audio_format}"}), 400
        format_opts = build_audio_options(audio_format)
    else:
        quality = quality or DEFAULT_QUALITY
        if quality not in VIDEO_QUALITIES:
            return jsonify({"error": f"Qualidade inválida: {quality}"}), 400
        format_opts = build_video_options(VIDEO_QUALITIES[quality])

    # Cada requisição baixa em um diretório temporário próprio: evita colisão
    # entre downloads simultâneos e permite apagar o arquivo após o envio.
    work_dir = tempfile.mkdtemp(prefix="vd-")

    ydl_opts = {
        **format_opts,
        "outtmpl": os.path.join(work_dir, "%(title)s.%(ext)s"),
        "windowsfilenames": True,
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
        "concurrent_fragment_downloads": 4,
        "http_headers": {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
        },
    }
    if os.path.isfile(COOKIE_FILE):
        ydl_opts["cookiefile"] = COOKIE_FILE

    try:
        with YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=True)
            downloads = info.get("requested_downloads") or []
            filename = downloads[0]["filepath"] if downloads else ydl.prepare_filename(info)

        response = send_file(
            filename,
            as_attachment=True,
            download_name=os.path.basename(filename),
        )
        response.call_on_close(lambda: shutil.rmtree(work_dir, ignore_errors=True))
        return response

    except DownloadError as e:
        shutil.rmtree(work_dir, ignore_errors=True)
        app.logger.warning("Falha no download: %s", e)
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        shutil.rmtree(work_dir, ignore_errors=True)
        app.logger.exception("Erro inesperado")
        return jsonify({"error": str(e)}), 500


if __name__ == "__main__":
    app.run(
        # Nunca deixe o debugger do Werkzeug ligado por padrão com host 0.0.0.0
        debug=os.environ.get("FLASK_DEBUG") == "1",
        host="0.0.0.0",
        port=int(os.environ.get("PORT", 5000)),
        threaded=True,
    )
