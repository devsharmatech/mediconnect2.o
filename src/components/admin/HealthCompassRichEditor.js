"use client";

import { useState, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import "react-quill-new/dist/quill.snow.css";
import {
  Code,
  Eye,
  FileEdit,
  Upload,
  Link2,
  Paperclip,
  MessageSquareQuote,
} from "lucide-react";

const ReactQuill = dynamic(() => import("react-quill-new"), {
  ssr: false,
  loading: () => (
    <div className="h-72 border border-slate-200 rounded bg-slate-50 flex items-center justify-center text-xs text-slate-500">
      Loading rich text editor...
    </div>
  ),
});

export function blocksToHtml(blocks = []) {
  let list = blocks;
  if (typeof list === "string") {
    try {
      list = JSON.parse(list);
    } catch {
      return "";
    }
  }
  if (!Array.isArray(list) || list.length === 0) return "";
  return list
    .map((b) => {
      if (!b || b.type === "table") return ""; // Tables are managed in the structured Table Editor so Quill never strips them
      if (b.type === "html") return b.html || "";
      if (b.type === "h2" || (b.type === "heading" && Number(b.level || 2) === 2)) {
        return `<h2>${b.text || ""}</h2>`;
      }
      if (b.type === "h3" || (b.type === "heading" && Number(b.level) === 3)) {
        return `<h3>${b.text || ""}</h3>`;
      }
      if (b.type === "paragraph") {
        return `<p>${b.text || ""}</p>`;
      }
      if (b.type === "quote") {
        return `<blockquote>${b.text || ""}</blockquote>`;
      }
      if (b.type === "list") {
        const tag = b.style === "ordered" ? "ol" : "ul";
        const items = (b.items || [])
          .filter(Boolean)
          .map((it) => `<li>${it}</li>`)
          .join("");
        return `<${tag}>${items}</${tag}>`;
      }
      if (b.type === "callout") {
        return `<blockquote><strong>${b.title || "Note"}:</strong> ${b.text || ""}</blockquote>`;
      }
      if (b.type === "image" && b.url) {
        return `<p><img src="${b.url}" alt="${b.alt || ""}" /></p>`;
      }
      return "";
    })
    .filter(Boolean)
    .join("\n");
}

export default function HealthCompassRichEditor({
  value = "",
  onChange,
  onUploadMedia,
}) {
  const [mode, setMode] = useState("editor"); // 'editor' | 'html' | 'preview'
  const [uploading, setUploading] = useState(false);
  const [showBacklinkBox, setShowBacklinkBox] = useState(false);
  const [linkText, setLinkText] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkNewTab, setLinkNewTab] = useState(true);
  const imageInputRef = useRef(null);
  const attachInputRef = useRef(null);

  const stats = useMemo(() => {
    const plain = String(value || "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const words = plain ? plain.split(" ").length : 0;
    const mins = Math.max(1, Math.ceil(words / 200));
    return { words, mins };
  }, [value]);

  const modules = useMemo(
    () => ({
      toolbar: {
        container: [
          [{ header: [2, 3, 4, false] }, { size: ["small", false, "large", "huge"] }],
          ["bold", "italic", "underline", "strike", { script: "sub" }, { script: "super" }],
          [{ color: [] }, { background: [] }],
          [{ list: "ordered" }, { list: "bullet" }, { list: "check" }, { indent: "-1" }, { indent: "+1" }],
          [{ align: [] }],
          ["blockquote", "code-block"],
          ["link", "image", "video"],
          ["clean"],
        ],
        handlers: {
          image: () => {
            imageInputRef.current?.click();
          },
        },
      },
      clipboard: {
        matchVisual: false,
      },
    }),
    []
  );

  const formats = [
    "header",
    "size",
    "bold",
    "italic",
    "underline",
    "strike",
    "script",
    "color",
    "background",
    "list",
    "indent",
    "align",
    "blockquote",
    "code-block",
    "link",
    "image",
    "video",
  ];

  const handleUploadFile = async (e, kind) => {
    const file = e.target.files?.[0];
    if (!file || !onUploadMedia) return;
    setUploading(true);
    try {
      await onUploadMedia(e, (url) => {
        if (!url) return;
        if (kind === "image") {
          onChange(`${value || ""}\n<p><img src="${url}" alt="${file.name}" /></p>`);
        } else {
          onChange(
            `${value || ""}\n<p><a href="${url}" target="_blank" rel="noopener noreferrer">Attachment: ${file.name}</a></p>`
          );
        }
      });
    } finally {
      setUploading(false);
      if (e.target) e.target.value = "";
    }
  };

  const handleInsertBacklink = () => {
    if (!linkText.trim() || !linkUrl.trim()) return;
    const targetAttrs = linkNewTab
      ? ` target="_blank" rel="noopener noreferrer"`
      : "";
    const anchorHtml = `<p><a href="${linkUrl.trim()}"${targetAttrs}>${linkText.trim()}</a></p>`;
    onChange(`${value || ""}\n${anchorHtml}`);
    setLinkText("");
    setLinkUrl("");
    setShowBacklinkBox(false);
  };

  const handleInsertCallout = () => {
    onChange(
      `${value || ""}\n<blockquote><strong>Key Takeaway:</strong> Write important clinical guidance here.</blockquote>`
    );
  };

  return (
    <div className="space-y-3">
      {/* Hidden file inputs for S3 Image & Attachment uploads */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={(e) => handleUploadFile(e, "image")}
      />
      <input
        ref={attachInputRef}
        type="file"
        accept=".pdf,.doc,.docx,.csv,.xlsx"
        className="hidden"
        onChange={(e) => handleUploadFile(e, "attachment")}
      />

      {/* Editor Mode & Quick Insert Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded p-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMode("editor")}
            className={`px-2.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 ${
              mode === "editor"
                ? "bg-[#0067A1] text-white"
                : "bg-white text-slate-700 border border-slate-200"
            }`}
          >
            <FileEdit className="w-3.5 h-3.5" />
            Rich Editor
          </button>
          <button
            type="button"
            onClick={() => setMode("html")}
            className={`px-2.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 ${
              mode === "html"
                ? "bg-[#0067A1] text-white"
                : "bg-white text-slate-700 border border-slate-200"
            }`}
          >
            <Code className="w-3.5 h-3.5" />
            HTML
          </button>
          <button
            type="button"
            onClick={() => setMode("preview")}
            className={`px-2.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 ${
              mode === "preview"
                ? "bg-[#0067A1] text-white"
                : "bg-white text-slate-700 border border-slate-200"
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Preview
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowBacklinkBox((v) => !v)}
            className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-white border border-slate-200 text-[#0067A1] hover:bg-slate-100 inline-flex items-center gap-1"
          >
            <Link2 className="w-3.5 h-3.5" />
            Backlink
          </button>
          <button
            type="button"
            onClick={handleInsertCallout}
            className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1"
          >
            <MessageSquareQuote className="w-3.5 h-3.5" />
            Callout
          </button>
          {onUploadMedia && (
            <>
              <button
                type="button"
                disabled={uploading}
                onClick={() => imageInputRef.current?.click()}
                className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-white border border-slate-200 text-[#0067A1] hover:bg-slate-100 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploading ? "Uploading..." : "Image"}</span>
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={() => attachInputRef.current?.click()}
                className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-white border border-slate-200 text-[#059669] hover:bg-slate-100 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Paperclip className="w-3.5 h-3.5" />
                <span>Attachment</span>
              </button>
            </>
          )}
          <span className="text-xs text-slate-500 font-medium pl-1">
            {stats.words} words · {stats.mins} min
          </span>
        </div>
      </div>

      {/* Inline Backlink Inserter */}
      {showBacklinkBox && (
        <div className="bg-sky-50 border border-sky-200 rounded p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
          <input
            type="text"
            value={linkText}
            onChange={(e) => setLinkText(e.target.value)}
            placeholder="Anchor text (e.g. Book CBC Lab Test)"
            className="sm:col-span-4 px-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
          />
          <input
            type="text"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="URL (e.g. /services/lab-tests or https://...)"
            className="sm:col-span-5 px-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
          />
          <label className="sm:col-span-2 flex items-center gap-1.5 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={linkNewTab}
              onChange={(e) => setLinkNewTab(e.target.checked)}
            />
            New tab
          </label>
          <button
            type="button"
            onClick={handleInsertBacklink}
            className="sm:col-span-1 px-3 py-1.5 rounded-md text-xs font-semibold bg-[#0067A1] text-white hover:bg-[#005282]"
          >
            Add
          </button>
        </div>
      )}

      {/* Editor Surface */}
      {mode === "editor" && (
        <div className="bg-white rounded border border-slate-200 overflow-hidden [&_.ql-toolbar]:border-0 [&_.ql-toolbar]:border-b [&_.ql-toolbar]:border-slate-200 [&_.ql-toolbar]:bg-slate-50 [&_.ql-container]:border-0 [&_.ql-editor]:min-h-[380px] [&_.ql-editor]:text-sm [&_.ql-editor]:leading-relaxed">
          <ReactQuill
            theme="snow"
            value={value}
            onChange={(html) => onChange(html)}
            modules={modules}
            formats={formats}
            placeholder="Write comprehensive, doctor-reviewed content with H2 sections, bold highlights, lists, backlinks, images, and attachments..."
          />
        </div>
      )}

      {mode === "html" && (
        <textarea
          rows={18}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full p-3 text-xs font-mono border border-slate-200 rounded bg-slate-900 text-slate-100 focus:outline-none"
          placeholder="<h2>Section Heading</h2><p>Content...</p>"
        />
      )}

      {mode === "preview" && (
        <div
          className="p-5 border border-slate-200 rounded bg-white prose prose-slate max-w-none min-h-[380px]"
          dangerouslySetInnerHTML={{
            __html:
              value || "<p class='text-slate-400'>Nothing to preview yet.</p>",
          }}
        />
      )}
    </div>
  );
}
