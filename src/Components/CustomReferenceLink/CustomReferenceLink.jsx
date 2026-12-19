import { useEffect, useState } from "react";
import { createCustomUploadSignedUrl } from "../../utils/customUploads";

const isHttpUrl = (value) => /^https?:\/\//i.test(String(value || "").trim());

function CustomReferenceLink({ value, label = "View uploaded reference", className = "" }) {
  const [resolvedUrl, setResolvedUrl] = useState(() => (isHttpUrl(value) ? String(value) : ""));
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let isCurrent = true;
    const rawValue = String(value || "").trim();

    if (!rawValue) {
      setResolvedUrl("");
      setResolving(false);
      setError("");
      return undefined;
    }

    if (isHttpUrl(rawValue)) {
      setResolvedUrl(rawValue);
      setResolving(false);
      setError("");
      return undefined;
    }

    setResolving(true);
    setError("");

    createCustomUploadSignedUrl(rawValue, 3600)
      .then((signedUrl) => {
        if (isCurrent) {
          setResolvedUrl(signedUrl);
        }
      })
      .catch((signedUrlError) => {
        if (isCurrent) {
          console.error("Custom reference URL error:", signedUrlError);
          setError("Could not load reference link.");
        }
      })
      .finally(() => {
        if (isCurrent) {
          setResolving(false);
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [value]);

  if (!value) return null;

  if (resolvedUrl) {
    return (
      <a
        className={className || undefined}
        href={resolvedUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        {label}
      </a>
    );
  }

  return (
    <span className="custom-reference-link-wrap">
      <button
        type="button"
        className={`custom-reference-link-btn ${className}`.trim()}
        disabled={resolving}
        onClick={async () => {
          setResolving(true);
          setError("");
          const tab = window.open("", "_blank");
          try {
            const url = await createCustomUploadSignedUrl(value, 3600);
            setResolvedUrl(url);
            if (tab && !tab.closed) {
              tab.location.replace(url);
            } else {
              window.open(url, "_blank", "noopener,noreferrer");
            }
          } catch (openError) {
            tab?.close();
            console.error("Custom reference link error:", openError);
            setError("Could not open reference image.");
          } finally {
            setResolving(false);
          }
        }}
      >
        {resolving ? "Loading..." : label}
      </button>
      {error && <small className="text-error">{error}</small>}
    </span>
  );
}

export default CustomReferenceLink;
