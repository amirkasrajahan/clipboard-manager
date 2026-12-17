import { useState } from 'react';

import '../App.css';

const FILE_SECTIONS = [['image', 'Images'], ['pdf', 'PDFs']];
export function ConcatBench(
        {handleCopy,
        benchText,
        setBenchText,
        benchItemCount,
        benchFiles,
        onClear}
        ) {
  const [copied, setCopied] = useState(false);

  return (
        <div className="bench-view">

          {/* title + char count */}
          <div className="bench-header">
            <h2 className="bench-title">Concat Bench</h2>
            <span className="bench-char-count">{benchText.length} chars</span>
          </div>

          {/* only meaningful once something's actually been added — hides on
              Clear or when this view is opened directly with nothing chosen */}
          {benchText.trim() !== '' && (
            <div className="bench-count-banner">
              {benchItemCount} item{benchItemCount !== 1 ? 's' : ''} chosen to concat
            </div>
          )}

          {/* the editable textarea - takes up all available space */}
          <textarea
            className="bench-textarea"
            value={benchText}
            onChange={(e) => setBenchText(e.target.value)}
            placeholder="Select items from History and click 'Add to Bench'..."
          />

          {/* one section per file type, only when something of that type was chosen */}
          {FILE_SECTIONS.map(([type, title]) => {
            const files = benchFiles.filter((file) => file.type === type);
            return files.length > 0 && (
              <section key={type} className="bench-section">
                <h3>{title}</h3>
                <ul>{files.map((file) => <li key={file.id}>{file.text}</li>)}</ul>
              </section>
            );
          })}

          {/* bottom buttons */}
          <div className="bench-actions">
            <button className="toolbar-btn" onClick={onClear}>
              Clear
            </button>
            <button
              className="toolbar-btn primary"
              onClick={() => handleCopy(benchText).then((ok) => {
                if (!ok) return;
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              })}
            >
              {copied && benchText !== '' ? <span className="copied-badge">Copied!</span> : 'Copy All'}
            </button>
          </div>

        </div>
  )
}