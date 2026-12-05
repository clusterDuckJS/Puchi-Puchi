import { createElement, useCallback, useEffect, useRef } from "react";
import {
  LuBold,
  LuImagePlus,
  LuItalic,
  LuList,
  LuListOrdered,
  LuSearch,
  LuUnderline,
} from "react-icons/lu";
import { sanitizeRichText } from "../../utils/richText";
import { SITE_ASSET_IMAGE_ACCEPT } from "./adminUtils";

export function PageHeader({ title, description, action }) {
  return (
    <header className="admin-page-header">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </header>
  );
}

export function SearchField({ placeholder, value, onChange }) {
  return (
    <label className="admin-search">
      <LuSearch />
      <input
        type="search"
        placeholder={placeholder}
        value={value ?? ""}
        onChange={(event) => onChange?.(event.target.value)}
      />
    </label>
  );
}

const editorActions = [
  { command: "bold", label: "Bold", icon: LuBold, tagName: "strong" },
  { command: "italic", label: "Italic", icon: LuItalic, tagName: "em" },
  { command: "underline", label: "Underline", icon: LuUnderline, tagName: "u" },
  { command: "bulletList", label: "Bulleted list", icon: LuList, listTagName: "ul" },
  { command: "numberedList", label: "Numbered list", icon: LuListOrdered, listTagName: "ol" },
];

export function RichTextEditor({ id, value, onChange, onImageUpload, isImageUploading = false }) {
  const editorRef = useRef(null);
  const selectionRef = useRef(null);
  const imageInputRef = useRef(null);

  const rememberSelection = useCallback(() => {
    const selection = window.getSelection();

    if (
      selection?.rangeCount &&
      editorRef.current?.contains(selection.anchorNode) &&
      editorRef.current?.contains(selection.focusNode)
    ) {
      selectionRef.current = selection.getRangeAt(0);
    }
  }, []);

  useEffect(() => {
    const editor = editorRef.current;
    const nextHtml = sanitizeRichText(value);

    if (editor && document.activeElement !== editor && editor.innerHTML !== nextHtml) {
      editor.innerHTML = nextHtml;
    }
  }, [value]);

  useEffect(() => {
    document.addEventListener("selectionchange", rememberSelection);

    return () => {
      document.removeEventListener("selectionchange", rememberSelection);
    };
  }, [rememberSelection]);

  const syncValue = () => {
    onChange(editorRef.current?.innerHTML || "");
  };

  const restoreSelection = () => {
    const selection = window.getSelection();

    if (!selectionRef.current || !selection || !editorRef.current) return;

    selection.removeAllRanges();
    selection.addRange(selectionRef.current);
  };

  const getFormattingRange = () => {
    const selection = window.getSelection();
    const activeRange = selection?.rangeCount ? selection.getRangeAt(0) : null;
    const savedRange = selectionRef.current;
    const editor = editorRef.current;

    const range = activeRange && editor?.contains(activeRange.commonAncestorContainer)
      ? activeRange
      : savedRange;

    if (range && !range.collapsed && editor?.contains(range.commonAncestorContainer)) {
      return range;
    }

    if (!editor || !editor.textContent?.trim()) return null;

    const fallbackRange = document.createRange();
    fallbackRange.selectNodeContents(editor);
    return fallbackRange;
  };

  const syncSanitizedValue = () => {
    const nextHtml = sanitizeRichText(editorRef.current?.innerHTML || "");

    if (editorRef.current && editorRef.current.innerHTML !== nextHtml) {
      editorRef.current.innerHTML = nextHtml;
    }

    onChange(nextHtml);
  };

  const selectNode = (node) => {
    const selection = window.getSelection();
    const range = document.createRange();

    range.selectNodeContents(node);
    selection?.removeAllRanges();
    selection?.addRange(range);
    selectionRef.current = range;
  };

  const placeCaretAtEnd = (node) => {
    const selection = window.getSelection();
    const range = document.createRange();

    range.selectNodeContents(node);
    range.collapse(false);
    selection?.removeAllRanges();
    selection?.addRange(range);
    selectionRef.current = range;
  };

  const ensureSelectionInEditor = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();

    if (!editor || !selection) return false;

    if (
      selection.rangeCount &&
      editor.contains(selection.anchorNode) &&
      editor.contains(selection.focusNode)
    ) {
      return true;
    }

    if (!editor.childNodes.length) {
      const paragraph = document.createElement("p");
      paragraph.appendChild(document.createElement("br"));
      editor.appendChild(paragraph);
      placeCaretAtEnd(paragraph);
      return true;
    }

    placeCaretAtEnd(editor.lastChild);
    return true;
  };

  const applyInlineFormat = (tagName) => {
    const range = getFormattingRange();

    if (!range) return;

    const wrapper = document.createElement(tagName);
    wrapper.appendChild(range.extractContents());
    range.insertNode(wrapper);
    selectNode(wrapper);
    syncValue();
  };

  const applyListFormat = (listTagName) => {
    const editor = editorRef.current;

    if (!editor || !ensureSelectionInEditor()) return;

    document.execCommand(
      listTagName === "ol" ? "insertOrderedList" : "insertUnorderedList",
      false,
      null,
    );
    syncValue();
  };

  const runCommand = (action) => {
    editorRef.current?.focus();
    restoreSelection();

    if (action.tagName) {
      applyInlineFormat(action.tagName);
    } else if (action.listTagName) {
      applyListFormat(action.listTagName);
    }

    rememberSelection();
  };

  const handlePaste = (event) => {
    event.preventDefault();
    const text = event.clipboardData.getData("text/plain");
    document.execCommand("insertText", false, text);
    syncValue();
  };

  const insertImage = (source) => {
    if (!source || !ensureSelectionInEditor()) return;

    const selection = window.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : selectionRef.current;

    if (!range) return;

    const image = document.createElement("img");
    image.src = source;
    image.alt = "Product description";
    range.deleteContents();
    range.insertNode(image);

    const nextRange = document.createRange();
    nextRange.setStartAfter(image);
    nextRange.collapse(true);
    selection?.removeAllRanges();
    selection?.addRange(nextRange);
    selectionRef.current = nextRange;
    syncSanitizedValue();
  };

  const handleImageChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file || !onImageUpload) return;

    try {
      const source = await onImageUpload(file);
      insertImage(source);
    } catch {
      // The parent surfaces upload errors alongside the product form.
    }
  };

  return (
    <div className="admin-rich-text">
      <div className="admin-rich-text-toolbar" aria-label="Description formatting">
        {editorActions.map((action) => (
          <button
            type="button"
            key={action.command}
            onMouseDown={(event) => {
              event.preventDefault();
              rememberSelection();
            }}
            onClick={() => runCommand(action)}
            aria-label={action.label}
            title={action.label}
          >
            {createElement(action.icon)}
          </button>
        ))}
        {onImageUpload && (
          <>
            <button
              type="button"
              onMouseDown={(event) => {
                event.preventDefault();
                rememberSelection();
              }}
              onClick={() => imageInputRef.current?.click()}
              disabled={isImageUploading}
              aria-label="Add description image"
              title="Add description image"
            >
              <LuImagePlus />
            </button>
            <input
              ref={imageInputRef}
              type="file"
              accept={SITE_ASSET_IMAGE_ACCEPT}
              onChange={handleImageChange}
              hidden
            />
          </>
        )}
      </div>
      <div
        id={id}
        ref={editorRef}
        className="admin-rich-text-input"
        contentEditable
        role="textbox"
        aria-multiline="true"
        onInput={syncValue}
        onKeyUp={rememberSelection}
        onMouseUp={rememberSelection}
        onBlur={syncSanitizedValue}
        onPaste={handlePaste}
        suppressContentEditableWarning
      />
    </div>
  );
}
