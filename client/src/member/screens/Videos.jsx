import { useEffect, useRef, useState } from 'react';
import { m } from '../mapi.js';
import { Top } from '../MemberApp.jsx';
import Icon from '../Icon.jsx';

const youtubeId = (url) => {
  const s = String(url || '');
  const mt = s.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/);
  return mt ? mt[1] : null;
};

export default function Videos() {
  const [videos, setVideos] = useState(null);
  const [state, setState] = useState({});
  const [filter, setFilter] = useState('All');
  const [playing, setPlaying] = useState(null);

  const loadState = () => m.get('/api/me/video-state').then((r) => r.ok && setState(Object.fromEntries(r.data.map((s) => [s.video_id, s]))));
  useEffect(() => { m.get('/api/videos').then((r) => setVideos(r.ok ? r.data : [])); loadState(); }, []);

  const cats = ['All', 'Saved', ...Array.from(new Set((videos || []).map((v) => v.discipline).filter(Boolean)))];
  const shown = (videos || []).filter((v) => filter === 'All' || (filter === 'Saved' ? state[v.id]?.favorite : v.discipline === filter));
  const resume = (videos || []).filter((v) => (state[v.id]?.progress_seconds || 0) > 10).slice(0, 3);

  const fav = async (v) => {
    const r = await m.post(`/api/videos/${v.id}/favorite`);
    if (r.ok) setState((s) => ({ ...s, [v.id]: { ...(s[v.id] || {}), favorite: r.data.favorite } }));
  };

  return (
    <div className="mapp-wrap">
      <Top title="Videos" back />
      <div className="m-chips" style={{ marginBottom: 12 }}>
        {cats.map((c) => <button key={c} className={`m-chip ${filter === c ? 'on' : ''}`} onClick={() => setFilter(c)}>{c}</button>)}
      </div>

      {filter === 'All' && resume.length > 0 && (
        <>
          <div className="m-label" style={{ marginTop: 6 }}>Continue watching</div>
          {resume.map((v) => <Row key={v.id} v={v} st={state[v.id]} onPlay={() => setPlaying(v)} onFav={() => fav(v)} />)}
          <div className="m-label">All videos</div>
        </>
      )}

      {videos === null ? <div className="m-skel" /> : shown.length === 0 ? <div className="m-empty">{filter === 'Saved' ? 'Tap the heart on a video to save it.' : 'No videos yet.'}</div> :
        shown.map((v) => <Row key={v.id} v={v} st={state[v.id]} onPlay={() => setPlaying(v)} onFav={() => fav(v)} />)}

      {playing && <Player v={playing} start={state[playing.id]?.progress_seconds || 0} onClose={() => { setPlaying(null); loadState(); }} />}
    </div>
  );
}

function Row({ v, st, onPlay, onFav }) {
  const yt = youtubeId(v.url);
  const thumb = v.thumbnail || (yt ? `https://img.youtube.com/vi/${yt}/mqdefault.jpg` : '');
  return (
    <div style={{ display: 'flex', alignItems: 'center' }}>
      <button className="m-vid" onClick={onPlay}>
        <div className="th" style={{ backgroundImage: thumb ? `url("${thumb}")` : undefined }}><Icon name="play" size={22} /></div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 15 }}>{v.title}</div>
          <div className="m-small">{[v.discipline, v.level, v.duration].filter(Boolean).join(' · ')}</div>
        </div>
      </button>
      <button onClick={onFav} aria-label={st?.favorite ? 'Unsave' : 'Save'} style={{ background: 'none', border: 0, padding: 10, color: st?.favorite ? 'var(--red)' : 'var(--grey)' }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill={st?.favorite ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2"><path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-3 4.5 4.5 0 0 1 8 3c0 6-8 11-8 11z" /></svg>
      </button>
    </div>
  );
}

function Player({ v, start, onClose }) {
  const ref = useRef(null);
  const last = useRef(0);
  const yt = youtubeId(v.url);
  const save = (sec) => m.post(`/api/videos/${v.id}/progress`, { seconds: Math.floor(sec) });
  useEffect(() => () => { if (ref.current) save(ref.current.currentTime); }, []); // save on close
  return (
    <div className="m-player" role="dialog" aria-modal="true" aria-label={v.title}>
      <div className="m-player-bar">
        <div style={{ fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.title}</div>
        <button onClick={onClose} aria-label="Close" style={{ background: 'none', border: 0, color: '#fff', padding: 6 }}><Icon name="x" size={26} /></button>
      </div>
      {yt ? (
        <iframe src={`https://www.youtube.com/embed/${yt}?autoplay=1&playsinline=1&rel=0`} title={v.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
      ) : (
        <video ref={ref} src={v.url} controls autoPlay playsInline
          onLoadedMetadata={(e) => { if (start > 5 && start < e.target.duration - 5) e.target.currentTime = start; }}
          onTimeUpdate={(e) => { const t = e.target.currentTime; if (Math.abs(t - last.current) > 15) { last.current = t; save(t); } }} />
      )}
    </div>
  );
}
