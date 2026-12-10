import { useState } from 'react';
import './App.css'
import axios from 'axios'

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:5000";

type Mode = "video" | "audio";

const VIDEO_QUALITIES = [
  { value: "1440", label: "QHD (1440p)" },
  { value: "1080", label: "FULL HD (1080p)" },
  { value: "720", label: "HD (720p)" },
];

const AUDIO_FORMATS = [
  { value: "wav", label: "WAV" },
  { value: "mp3", label: "MP3" },
];

function getFilenameFromDisposition(disposition: string | undefined, fallback: string) {
  if (!disposition) return fallback;

  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) return decodeURIComponent(utf8Match[1]);

  const asciiMatch = disposition.match(/filename="?([^";]+)"?/i);
  if (asciiMatch?.[1]) return asciiMatch[1];

  return fallback;
}

// Com responseType "blob", o JSON de erro do backend também vem como Blob.
async function getErrorMessage(error: unknown) {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data;
    if (data instanceof Blob) {
      try {
        const parsed = JSON.parse(await data.text());
        if (parsed?.error) return String(parsed.error);
      } catch {
        // resposta não era JSON
      }
    }
    if (!error.response) return "Não foi possível conectar ao servidor.";
  }
  return "Erro ao baixar o arquivo.";
}

function App() {
  const [videoUrl, setVideoUrl] = useState("");
  const [quality, setQuality] = useState("1080");
  const [audioFormat, setAudioFormat] = useState("wav");
  const [active, setActive] = useState<Mode>("video");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canDownload = videoUrl.trim() !== "" && !loading;

  const downloadFile = async () => {
    if (!canDownload) return;

    const requestBody =
      active === "video"
        ? { url: videoUrl.trim(), quality }
        : { url: videoUrl.trim(), audioFormat };

    try {
      setLoading(true);
      setError(null);

      const response = await axios.post(`${API_URL}/download`, requestBody, {
        responseType: "blob",
      });

      const fallback = active === "video" ? "video.mp4" : `audio.${audioFormat}`;
      const filename = getFilenameFromDisposition(
        response.headers["content-disposition"],
        fallback,
      );

      const url = window.URL.createObjectURL(response.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Erro ao baixar arquivo:", err);
      setError(await getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const options = active === "video" ? VIDEO_QUALITIES : AUDIO_FORMATS;

  return (
    <div className='main'>
      <div className='title'>
        <h1>VIDEO DOWNLOADER</h1>
        <p>Projeto desenvolvido apenas para fins de estudo e aprendizado.</p>
      </div>
      <form
        className='download-section'
        onSubmit={(e) => {
          e.preventDefault();
          downloadFile();
        }}
      >
        <div className="section-bar">
          <div className={`section-video ${active === "video" ? "active" : ""}`} onClick={() => setActive("video")}>Vídeo</div>
          <div className={`section-audio ${active === "audio" ? "active" : ""}`} onClick={() => setActive("audio")}>Áudio</div>
        </div>
        <div className='inputs'>
          <label htmlFor="video-url">URL do vídeo</label>
          <input
            id="video-url"
            type="url"
            placeholder='https://www.youtube.com/watch?v='
            value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)}
          />
          <label htmlFor="format-select">
            {active === "video" ? "Qualidade do vídeo" : "Formato do áudio"}
          </label>
          <select
            id="format-select"
            className='select-quality'
            value={active === "video" ? quality : audioFormat}
            onChange={(e) =>
              active === "video" ? setQuality(e.target.value) : setAudioFormat(e.target.value)
            }
          >
            {options.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
        {error && <p className='error'>{error}</p>}
        <button type="submit" disabled={!canDownload}>
          {loading ? "Fazendo download..." : "Download"}
        </button>
      </form>
    </div>
  )
}

export default App
