import React from "react";

interface ArticleContentProps {
  content: string;
  className?: string;
}

/**
 * Parses inline formatting:
 * **bold**, *italic*, <u>underline</u>, [link text](url), <b>bold</b>, <i>italic</i>
 */
function parseInline(text: string): React.ReactNode[] {
  // Regex to match markdown links, bold, italic, underline, or html tags
  const tokens: React.ReactNode[] = [];
  let remaining = text;
  let keyIndex = 0;

  // Pattern matches:
  // 1. Markdown link: [text](url)
  // 2. Bold: **text**
  // 3. Italic: *text* or _text_
  // 4. Underline: <u>text</u>
  // 5. HTML bold: <b>text</b>
  // 6. HTML italic: <i>text</i>
  const regex = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*|_([^_]+)_|<u>(.*?)<\/u>|<b>(.*?)<\/b>|<i>(.*?)<\/i>/;

  while (remaining.length > 0) {
    const match = remaining.match(regex);
    if (!match || match.index === undefined) {
      tokens.push(remaining);
      break;
    }

    // Push text before match
    if (match.index > 0) {
      tokens.push(remaining.substring(0, match.index));
    }

    const fullMatch = match[0];
    const key = `inline-${keyIndex++}`;

    if (match[1] && match[2]) {
      // Link [text](url)
      tokens.push(
        <a
          key={key}
          href={match[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#D22027] font-bold underline hover:text-[#b01920] transition-colors"
        >
          {match[1]}
        </a>
      );
    } else if (match[3]) {
      // **bold**
      tokens.push(
        <strong key={key} className="font-extrabold text-slate-900">
          {match[3]}
        </strong>
      );
    } else if (match[4] || match[5]) {
      // *italic* or _italic_
      tokens.push(
        <em key={key} className="italic text-slate-800">
          {match[4] || match[5]}
        </em>
      );
    } else if (match[6]) {
      // <u>underline</u>
      tokens.push(
        <span key={key} className="underline decoration-[#D22027] decoration-2 underline-offset-4">
          {match[6]}
        </span>
      );
    } else if (match[7]) {
      // <b>bold</b>
      tokens.push(
        <strong key={key} className="font-extrabold text-slate-900">
          {match[7]}
        </strong>
      );
    } else if (match[8]) {
      // <i>italic</i>
      tokens.push(
        <em key={key} className="italic text-slate-800">
          {match[8]}
        </em>
      );
    } else {
      tokens.push(fullMatch);
    }

    remaining = remaining.substring(match.index + fullMatch.length);
  }

  return tokens;
}

type SegmentKind = "hr" | "h1" | "h2" | "h3" | "quote" | "ul" | "ol" | "p";

interface Segment {
  kind: SegmentKind;
  lines: string[];
}

function lineKind(line: string): SegmentKind {
  if (line === "---" || line === "***") return "hr";
  if (/^###\s+/.test(line)) return "h3";
  if (/^##\s+/.test(line)) return "h2";
  if (/^#\s+/.test(line)) return "h1";
  if (/^>\s?/.test(line)) return "quote";
  if (/^[-*•]\s+/.test(line)) return "ul";
  if (/^\d+[.)]\s+/.test(line)) return "ol";
  return "p";
}

/**
 * Splits the article into blocks. Paragraphs are separated by blank lines, but headings,
 * list items and quotes are recognised line by line, so text pasted without blank lines
 * (e.g. a heading straight after a paragraph, or a list followed by a sentence) still renders properly.
 */
function toSegments(content: string): Segment[] {
  const segments: Segment[] = [];
  for (const block of content.split(/\n\s*\n/)) {
    let current = null as Segment | null;
    for (const raw of block.split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      const kind = lineKind(line);
      const groups = kind === "p" || kind === "ul" || kind === "ol" || kind === "quote";
      if (groups && current?.kind === kind) {
        current.lines.push(line);
      } else {
        current = { kind, lines: [line] };
        segments.push(current);
      }
    }
  }
  return segments;
}

export default function ArticleContent({ content, className = "" }: ArticleContentProps) {
  if (!content) return null;

  const segments = toSegments(content);

  return (
    <div className={`space-y-5 text-slate-700 text-base md:text-lg leading-relaxed font-sans ${className}`}>
      {segments.map(({ kind, lines }, blockIndex) => {
        const text = lines[0];

        switch (kind) {
          case "hr":
            return <hr key={blockIndex} className="my-8 border-slate-200" />;

          case "h1":
            return (
              <h2
                key={blockIndex}
                className="text-2xl sm:text-3xl font-black text-slate-900 mt-8 mb-4 border-l-4 border-[#D22027] pl-4 tracking-tight"
              >
                {parseInline(text.replace(/^#\s+/, ""))}
              </h2>
            );

          case "h2":
            return (
              <h3
                key={blockIndex}
                className="text-xl sm:text-2xl font-black text-slate-900 mt-7 mb-3 border-l-4 border-[#D22027] pl-3.5 tracking-tight"
              >
                {parseInline(text.replace(/^##\s+/, ""))}
              </h3>
            );

          case "h3":
            return (
              <h4 key={blockIndex} className="text-lg sm:text-xl font-bold text-slate-900 mt-6 mb-2 tracking-tight">
                {parseInline(text.replace(/^###\s+/, ""))}
              </h4>
            );

          case "quote":
            return (
              <blockquote
                key={blockIndex}
                className="border-l-4 border-[#D22027] bg-red-50/40 p-4 sm:p-5 rounded-r-2xl my-5 text-slate-800 italic font-medium leading-relaxed shadow-sm"
              >
                {parseInline(lines.map((line) => line.replace(/^>\s?/, "")).join(" "))}
              </blockquote>
            );

          case "ul":
            return (
              <ul key={blockIndex} className="space-y-2.5 my-4 pl-2">
                {lines.map((line, liIndex) => (
                  <li key={liIndex} className="flex items-start gap-3">
                    <span className="w-2 h-2 rounded-full bg-[#D22027] shrink-0 mt-2.5"></span>
                    <span className="flex-1 leading-relaxed">{parseInline(line.replace(/^[-*•]\s+/, ""))}</span>
                  </li>
                ))}
              </ul>
            );

          case "ol":
            return (
              <ol key={blockIndex} className="space-y-2.5 my-4 pl-2">
                {lines.map((line, liIndex) => {
                  // Show the number as written, so a list interrupted by a paragraph keeps counting
                  const match = line.match(/^(\d+)[.)]\s+(.*)$/);
                  const number = match ? match[1] : String(liIndex + 1);
                  const itemText = match ? match[2] : line;
                  return (
                    <li key={liIndex} className="flex items-start gap-3">
                      <span className="min-w-6 h-6 px-1 rounded-full bg-red-100 text-[#D22027] text-xs font-black flex items-center justify-center shrink-0 mt-0.5">
                        {number}
                      </span>
                      <span className="flex-1 leading-relaxed">{parseInline(itemText)}</span>
                    </li>
                  );
                })}
              </ol>
            );

          default:
            // Paragraph: consecutive lines keep their line breaks
            return (
              <p key={blockIndex} className="leading-relaxed">
                {lines.map((line, lineIdx) => (
                  <React.Fragment key={lineIdx}>
                    {parseInline(line)}
                    {lineIdx < lines.length - 1 && <br />}
                  </React.Fragment>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
}
