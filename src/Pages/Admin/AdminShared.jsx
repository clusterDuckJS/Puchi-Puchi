import { createElement, useCallback, useEffect, useId, useRef, useState } from "react";
import {
  LuArrowDownRight,
  LuArrowUpRight,
  LuBold,
  LuImagePlus,
  LuItalic,
  LuList,
  LuListOrdered,
  LuMinus,
  LuSearch,
  LuUnderline,
} from "react-icons/lu";
import { sanitizeRichText } from "../../utils/richText";
import { SITE_ASSET_IMAGE_ACCEPT } from "./adminUtils";
import { TIMEFRAME_OPTIONS } from "./analyticsMetrics";

export function PageHeader({ title, description, eyebrow, action }) {
  return (
    <header className="admin-page-header">
      <div className="admin-page-header-copy">
        {eyebrow && <span className="admin-page-eyebrow">{eyebrow}</span>}
        <h1 id="admin-main-heading" tabIndex={-1}>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="admin-page-header-action">{action}</div>}
    </header>
  );
}

export function SearchField({ placeholder, value, onChange, label = "Search" }) {
  const inputId = useId();

  return (
    <label className="admin-search" htmlFor={inputId}>
      <LuSearch aria-hidden="true" />
      <span className="visually-hidden">{label}</span>
      <input
        id={inputId}
        type="search"
        placeholder={placeholder}
        value={value ?? ""}
        onChange={(event) => onChange?.(event.target.value)}
      />
    </label>
  );
}

export function TrendPill({ delta, label = "vs prior period" }) {
  if (delta === null || delta === undefined) return null;

  const isPositive = delta > 0;
  const isNegative = delta < 0;
  const tone = isPositive ? "is-up" : isNegative ? "is-down" : "is-flat";
  const Icon = isPositive ? LuArrowUpRight : isNegative ? LuArrowDownRight : LuMinus;
  const formatted = `${isPositive ? "+" : ""}${delta}%`;

  return (
    <span className={`admin-trend-pill ${tone}`} title={`${formatted} ${label}`}>
      <Icon aria-hidden="true" />
      <span>{formatted}</span>
    </span>
  );
}

export function TimeframeSelector({ value, onChange, includeAll = true, ariaLabel = "Select time range" }) {
  const options = includeAll
    ? TIMEFRAME_OPTIONS
    : TIMEFRAME_OPTIONS.filter((item) => item.key !== "all");

  return (
    <div className="admin-timeframe" role="group" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          className={`admin-timeframe-btn ${value === option.key ? "is-active" : ""}`}
          aria-pressed={value === option.key}
          onClick={() => onChange(option.key)}
          title={option.description}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function ProgressRing({
  value = 0,
  max = 100,
  label,
  displayValue,
  sublabel,
  size = 92,
  tone = "primary",
}) {
  const clamped = Math.max(0, Math.min(max, Number(value) || 0));
  const percent = max > 0 ? Math.round((clamped / max) * 100) : 0;
  const centerLabel = displayValue ?? `${percent}%`;

  return (
    <div className={`admin-progress-ring tone-${tone}`}>
      <div
        className="admin-progress-ring-track"
        style={{ "--size": `${size}px`, "--value": percent }}
      >
        <progress
          className="admin-progress-ring-input"
          value={percent}
          max={100}
          aria-label={label}
          aria-valuetext={`${centerLabel}${sublabel ? ` ${sublabel}` : ""}`}
        />
        <div className="admin-progress-ring-center" aria-hidden="true">
          <strong>{centerLabel}</strong>
          {sublabel && <span>{sublabel}</span>}
        </div>
      </div>
    </div>
  );
}

export function AccessibleTabs({ tabs, activeTab, onChange, ariaLabel }) {
  const tabRefs = useRef([]);

  const handleKeyDown = (event, index) => {
    let nextIndex = index;

    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % tabs.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabs.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const nextTab = tabs[nextIndex];
    if (nextTab) {
      onChange(nextTab.id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div className="admin-tablist" role="tablist" aria-label={ariaLabel}>
      {tabs.map((tab, index) => {
        const isSelected = activeTab === tab.id;
        const Icon = tab.icon;

        return (
          <button
            key={tab.id}
            ref={(el) => {
              tabRefs.current[index] = el;
            }}
            id={`admin-tab-${tab.id}`}
            type="button"
            role="tab"
            className="admin-tab-btn"
            aria-selected={isSelected}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            {Icon && <Icon aria-hidden="true" />}
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function RevenueBarChart({
  data = [],
  valueKey = "revenuePaise",
  secondaryKey = "orders",
  formatValue,
  formatSecondary,
  caption,
  accentColor = "var(--color-primary)",
}) {
  const [hoveredIndex, setHoveredIndex] = useState(null);
  const maxValue = Math.max(1, ...data.map((point) => Number(point[valueKey]) || 0));
  const totalValue = data.reduce((sum, point) => sum + (Number(point[valueKey]) || 0), 0);
  const activeIndex = hoveredIndex !== null && data[hoveredIndex] ? hoveredIndex : data.length - 1;
  const activePoint = data[activeIndex];

  if (!data.length) {
    return <p className="admin-empty-panel">No activity recorded for this time range yet.</p>;
  }

  const labelStep = data.length > 45 ? 10 : data.length > 20 ? 5 : data.length > 10 ? 2 : 1;
  const svgWidth = 720;
  const svgHeight = 210;
  const padTop = 18;
  const padBottom = 28;
  const plotHeight = svgHeight - padTop - padBottom;
  const barSlot = svgWidth / data.length;
  const barWidth = Math.max(4, Math.min(26, barSlot * 0.64));

  return (
    <figure className="admin-chart-figure">
      <div className="admin-chart-readout">
        <div>
          <span className="admin-chart-readout-label">
            {activePoint?.label || activePoint?.date || "Selected day"}
          </span>
          <strong>
            {activePoint ? formatValue(activePoint[valueKey] || 0) : formatValue(totalValue)}
          </strong>
        </div>
        {activePoint && secondaryKey && formatSecondary && (
          <span className="admin-chart-readout-sub">
            {formatSecondary(activePoint[secondaryKey] || 0)}
          </span>
        )}
      </div>

      <svg
        className="admin-svg-chart"
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        role="img"
        aria-label={caption}
        preserveAspectRatio="none"
      >
        <title>{caption}</title>
        {[0.25, 0.5, 0.75, 1].map((fraction) => {
          const y = padTop + plotHeight * (1 - fraction);
          return (
            <line
              key={fraction}
              x1="0"
              y1={y}
              x2={svgWidth}
              y2={y}
              className="admin-chart-gridline"
            />
          );
        })}

        {data.map((point, index) => {
          const val = Number(point[valueKey]) || 0;
          const barHeight = val > 0 ? Math.max(4, (val / maxValue) * plotHeight) : 2;
          const x = index * barSlot + (barSlot - barWidth) / 2;
          const y = padTop + plotHeight - barHeight;
          const isHighlighted = index === activeIndex;

          return (
            <g
              key={point.date || index}
              className="admin-chart-bar-group"
              onMouseEnter={() => setHoveredIndex(index)}
              onFocus={() => setHoveredIndex(index)}
              tabIndex={0}
              aria-label={`${point.label || point.date}: ${formatValue(val)}${secondaryKey && formatSecondary ? `, ${formatSecondary(point[secondaryKey] || 0)}` : ""}`}
            >
              <rect
                x={index * barSlot}
                y={padTop}
                width={barSlot}
                height={plotHeight}
                fill="transparent"
              />
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={barHeight}
                rx={Math.min(6, barWidth / 2)}
                fill={accentColor}
                opacity={val === 0 ? 0.16 : isHighlighted ? 1 : 0.65}
              />
            </g>
          );
        })}
      </svg>

      <div className="admin-chart-x-axis" aria-hidden="true">
        {data.map((point, index) => (
          <span key={point.date || index}>
            {index % labelStep === 0 || index === data.length - 1 ? (point.label || point.date) : ""}
          </span>
        ))}
      </div>

      <figcaption className="visually-hidden">
        {caption}. Total across period: {formatValue(totalValue)}.
      </figcaption>
    </figure>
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
