import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, Send, X, Mic, MicOff, ExternalLink, Copy, Check, Trash2 } from 'lucide-react';
import { smartAskAi } from '../utils/liveClientApi.js';

const INITIAL_PROMPTS = [
  "Is today's air quality safe for running?",
  'What is the weather in Tokyo right now?',
  'How do I clear cache & cookies in Chrome?',
  'Compare Cloudflare 1.1.1.1 vs Google 8.8.8.8 DNS',
  'Explain WebRTC vs WebSockets',
  'Convert 77 F to C',
];

function renderInline(text) {
  const parts = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(<code key={key++}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(<em key={key++}>{token.slice(1, -1)}</em>);
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}

function MarkdownText({ text }) {
  const lines = String(text || '').split('\n');
  const blocks = [];
  let listItems = [];

  const flushList = (idx) => {
    if (listItems.length) {
      blocks.push(
        <ul key={`ul-${idx}`}>
          {listItems.map((item, k) => (
            <li key={k}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      listItems = [];
    }
  };

  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) {
      flushList(i);
      return;
    }
    if (line === '---') {
      flushList(i);
      blocks.push(<hr key={`hr-${i}`} />);
      return;
    }
    if (line.startsWith('### ')) {
      flushList(i);
      blocks.push(<h3 key={`h3-${i}`}>{renderInline(line.slice(4))}</h3>);
      return;
    }
    if (line.startsWith('## ')) {
      flushList(i);
      blocks.push(<h3 key={`h2-${i}`}>{renderInline(line.slice(3))}</h3>);
      return;
    }
    if (line.startsWith('> ')) {
      flushList(i);
      blocks.push(<blockquote key={`bq-${i}`}>{renderInline(line.slice(2))}</blockquote>);
      return;
    }
    if (line.startsWith('- ') || line.startsWith('* ')) {
      listItems.push(line.slice(2));
      return;
    }
    flushList(i);
    blocks.push(<p key={`p-${i}`}>{renderInline(line)}</p>);
  });
  flushList(lines.length);

  return <>{blocks}</>;
}

export default function AiAgentPanel({ weather, onClose, fullPage = false }) {
  const city = weather?.location?.name || 'your location';
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      text: `Hello! I'm **Tej AI**, your live weather and internet assistant.\n\nAsk me anything about **${city}** (humidity, air quality, outfit advice, forecasts), look up **any city worldwide**, or ask about **internet browsers, DNS, web services, protocols, and general knowledge**.`,
      toolsUsed: ['Live Weather', 'Web Search'],
      sources: [],
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState(INITIAL_PROMPTS);
  const [copiedId, setCopiedId] = useState(null);
  const [listening, setListening] = useState(false);
  const endRef = useRef(null);
  const recognitionRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendQuery = async (overrideText) => {
    const query = String(overrideText ?? input).trim();
    if (!query || loading) return;

    const userMsg = { id: `u-${Date.now()}`, role: 'user', text: query };
    setMessages((prev) => [...prev, userMsg]);
    if (!overrideText) setInput('');
    setLoading(true);

    try {
      const data = await smartAskAi({
        query,
        weatherContext: weather,
        history: messages.slice(-6),
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.answer,
          toolsUsed: data.toolsUsed || [],
          sources: data.sources || [],
        },
      ]);
      if (Array.isArray(data.suggestions) && data.suggestions.length) {
        setSuggestions(data.suggestions);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: `I couldn't reach the live assistant service right now (${err.message}). Please try again in a moment.`,
          toolsUsed: ['Offline'],
          sources: [],
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const toggleVoice = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setInput(transcript);
        sendQuery(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const copyAnswer = async (id, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  const clearChat = () => {
    setMessages((prev) => [prev[0]]);
    setSuggestions(INITIAL_PROMPTS);
  };

  const hasVoice = typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  const inner = (
    <>
      <div className="ai-header">
        <div className="ai-title-row">
          <div className="ai-avatar">
            <Sparkles size={18} />
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: '0.96rem', letterSpacing: '-0.02em' }}>
              Tej AI Assistant
            </div>
            <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>
              Live weather, browsers &amp; internet services
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="mono-btn is-icon"
            style={{ width: 34, height: 34, borderRadius: 11 }}
            onClick={clearChat}
            title="Clear conversation"
            aria-label="Clear conversation"
          >
            <Trash2 size={15} />
          </button>
          {onClose && (
            <button
              type="button"
              className="mono-btn is-icon"
              style={{ width: 34, height: 34, borderRadius: 11 }}
              onClick={onClose}
              title="Close assistant"
              aria-label="Close assistant"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      <div className="ai-messages" role="log" aria-live="polite">
        {messages.map((m) => (
          <div className={`ai-bubble ${m.role === 'user' ? 'is-user' : 'is-assistant'}`} key={m.id}>
            {m.role === 'assistant' && m.toolsUsed?.length > 0 && (
              <div className="ai-tools-row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {m.toolsUsed.map((t) => (
                    <span className="ai-tool-tag" key={t}>{t}</span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => copyAnswer(m.id, m.text)}
                  title="Copy answer"
                  aria-label="Copy answer"
                  style={{ border: 0, background: 'transparent', color: 'var(--ink-muted)', cursor: 'pointer', padding: 2 }}
                >
                  {copiedId === m.id ? <Check size={13} /> : <Copy size={13} />}
                </button>
              </div>
            )}

            <MarkdownText text={m.text} />

            {m.sources?.length > 0 && (
              <div className="ai-sources">
                {m.sources.map((s, idx) => (
                  <a
                    key={`${s.url}-${idx}`}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ai-source-link"
                  >
                    <ExternalLink size={11} />
                    <span>{s.title}</span>
                  </a>
                ))}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="ai-bubble is-assistant">
            <div className="ai-typing" aria-label="Searching live sources">
              <span />
              <span />
              <span />
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="ai-suggestions" aria-label="Quick prompts">
        {suggestions.map((prompt) => (
          <button
            type="button"
            className="ai-suggest-chip"
            key={prompt}
            onClick={() => sendQuery(prompt)}
          >
            {prompt}
          </button>
        ))}
      </div>

      <form
        className="ai-input-bar"
        onSubmit={(e) => {
          e.preventDefault();
          sendQuery();
        }}
      >
        <div className="ai-input-well">
          <input
            id={fullPage ? 'ai-input-full' : 'ai-input-drawer'}
            className="ai-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about weather, browsers, DNS, or anything..."
            aria-label="Ask Tej AI"
          />
          {hasVoice && (
            <button
              type="button"
              onClick={toggleVoice}
              title={listening ? 'Stop voice input' : 'Voice search'}
              aria-label={listening ? 'Stop voice input' : 'Voice search'}
              style={{
                border: 0,
                background: 'transparent',
                color: listening ? 'var(--bad)' : 'var(--ink-muted)',
                cursor: 'pointer',
                padding: 8,
                display: 'grid',
                placeItems: 'center',
              }}
            >
              {listening ? <MicOff size={17} /> : <Mic size={17} />}
            </button>
          )}
        </div>
        <button
          type="submit"
          className="mono-btn is-primary is-icon"
          disabled={loading || !input.trim()}
          aria-label="Send message"
        >
          <Send size={17} />
        </button>
      </form>
    </>
  );

  if (fullPage) {
    return <section className="mono-card ai-panel-full" aria-label="Tej AI Assistant">{inner}</section>;
  }

  return (
    <div
      className="ai-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Tej AI Assistant"
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <aside className="ai-drawer">{inner}</aside>
    </div>
  );
}
