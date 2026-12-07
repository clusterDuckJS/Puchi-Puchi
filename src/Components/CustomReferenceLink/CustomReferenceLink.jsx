import { useState } from "react";
import { createCustomUploadSignedUrl } from "../../utils/customUploads";

function CustomReferenceLink({ value, label = "View uploaded reference", className = "" }) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");

  if (!value) return null;

  const handleOpen = async (event) => {
    event.preventDefault();
    if (opening) return;

    setOpening(true);
    setError("");
    const previewWindow = window.open("", "_blank", "noopener,noreferrer");

    try {
      const signedUrl = await createCustomUploadSignedUrl(value, 3600);
      if (previewWindow) {
        previewWindow.location.replace(signedUrl);
      } else {
        window.open(signedUrl, "_blank", "noopener,noreferrer");
      }
    } catch (openError) {
      previewWindow?.close();
      console.error("Custom reference preview error:", openError);
      setError("Could not open reference image.");
    } finally {
      setOpening(false);
    }
  };

  return (
    <span className="custom-reference-link-wrap">
      <button
        type="button"
        className={`custom-reference-link-btn ${className}`.trim()}
        onClick={handleOpen}
        disabled={opening}
      >
        {opening ? "Opening..." : label}
      </button>
      {error && <small className="text-error">{error}</small>}
    </span>
  );
}

export default CustomReferenceLink;
