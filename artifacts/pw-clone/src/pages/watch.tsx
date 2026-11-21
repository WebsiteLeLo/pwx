import { useEffect, useState, useRef } from "react";
import { DrmPlayer, DrmPlayerRef } from "@/components/DrmPlayer";
import { useScheduleDetails, getPdfUrl, useSlides } from "@/hooks/usePWApi";
import { ArrowLeft, Send, Layers, X } from "lucide-react";

export default function Watch() {
  const [params, setParams] = useState({
    batchId: "",
    subjectId: "",
    videoId: "",
    videoType: "",
    topicId: "",
    backUrl: "",
  });
  const [showSlides, setShowSlides] = useState(false);
  const playerRef = useRef<DrmPlayerRef>(null);

  useEffect(() => {
    // Parse URL params
    const searchParams = new URLSearchParams(window.location.search);
    const vId =
      searchParams.get("videoId") ||
      searchParams.get("childId") ||
      searchParams.get("scheduleId") ||
      searchParams.get("schId") ||
      searchParams.get("video_id") ||
      "";

    const rawSub =
      searchParams.get("subjectId") ||
      searchParams.get("subject_id") ||
      searchParams.get("subject_id_original") ||
      "";
    const cleanSub =
      rawSub.includes("[object") || rawSub.includes("%5Bobject") ? "" : rawSub;

    if (vId) {
      setParams({
        batchId: searchParams.get("batchId") || searchParams.get("batch_id") || "",
        subjectId: cleanSub,
        videoId: vId,
        videoType: searchParams.get("video_type") || searchParams.get("videoType") || "",
        topicId: searchParams.get("topicId") || searchParams.get("topic_id") || vId,
        backUrl: searchParams.get("backUrl") || "",
      });
    }
  }, []);

  const { data: scheduleData } = useScheduleDetails(
    params.batchId,
    params.subjectId,
    params.videoId
  );

  const { data: slidesData } = useSlides(
    params.batchId,
    params.subjectId,
    params.videoId
  );

  const schedData = scheduleData?.data;
  const rawSched  = schedData as any;
  const resolvedSubjectId =
    params.subjectId ||
    rawSched?.batchSubjectId ||
    (typeof rawSched?.subjectId === "object"
      ? rawSched?.subjectId?._id
      : rawSched?.subjectId) ||
    rawSched?.subject?._id ||
    rawSched?.subject?.slug ||
    "";
  const sp = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const title = schedData?.topic || sp?.get("title") || "Lecture Video";
  const poster = (schedData as any)?.image || sp?.get("poster") || "";

  const tgBotUrl = params.batchId && params.videoId
    ? `https://t.me/AS_MultiverseRoBot?start=${params.batchId.trim()}_${params.videoId.trim()}`
    : "";

  const hwList = schedData?.homeworkIds ?? [];
  const attachments = hwList.flatMap((hw) =>
    (hw.attachmentIds ?? [])
      .map((att) => ({
        name: att.name || hw.topic || "Attachment",
        url: getPdfUrl(att),
      }))
      .filter((a) => !!a.url && (a.url.includes(".pdf") || a.url.includes(".doc") || a.url.startsWith("http")))
  );

  const slides = slidesData?.data?.slides ?? [];

  const handleGoBack = () => {
    if (params.backUrl) {
      window.location.href = params.backUrl;
    } else if (params.batchId) {
      window.location.href = `/batch/${encodeURIComponent(params.batchId)}`;
    } else {
      window.history.back();
    }
  };

  if (!params.videoId) {
    return (
      <div className="fixed inset-0 bg-[#0a0a0f] text-white flex items-center justify-center p-6 text-center">
        <div className="space-y-3">
          <h2 className="text-xl font-bold">No lecture selected</h2>
          <p className="text-zinc-400 text-sm">Please select a video from the topic or batch page.</p>
          <button
            onClick={() => window.history.back()}
            className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-white rounded-lg text-sm font-medium transition-colors cursor-pointer"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-screen bg-black flex flex-col font-sans select-none overflow-hidden">
      {/* ── Top Bar ────────────────────────────────────────────── */}
      <header className="flex items-center justify-between px-3 sm:px-6 py-2 sm:py-2.5 bg-zinc-950/90 backdrop-blur-md border-b border-zinc-800/80 sticky top-0 z-30 shrink-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <button
            onClick={handleGoBack}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white text-xs font-medium transition-colors shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Back</span>
          </button>

          <h1 className="text-xs sm:text-sm font-semibold text-zinc-100 truncate">
            {title}
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {tgBotUrl && (
            <a
              href={tgBotUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-400 border border-sky-500/30 hover:border-sky-500/50 text-xs font-semibold transition-all cursor-pointer"
              title="Open lecture in Telegram Bot"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Telegram Bot</span>
            </a>
          )}

          {slides.length > 0 && (
            <button
              onClick={() => setShowSlides((p) => !p)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0 cursor-pointer ${
                showSlides
                  ? "bg-sky-500 text-white shadow-lg shadow-sky-500/20"
                  : "bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Slides ({slides.length})</span>
            </button>
          )}
        </div>
      </header>

      {/* ── Main Player Area ───────────────────────────────────── */}
      <div className="flex-1 flex overflow-hidden min-h-0 relative">
        <div className="flex-1 relative h-full min-w-0 bg-black">
          <DrmPlayer
            ref={playerRef}
            batchId={params.batchId}
            subjectId={resolvedSubjectId || params.subjectId}
            childId={params.videoId}
            title={title}
            poster={poster}
            videoType={params.videoType}
            topicId={params.topicId}
            attachments={attachments}
            onOpenSlides={() => setShowSlides(true)}
          />
        </div>

        {/* ── Slides Drawer ──────────────────────────────────────── */}
        {showSlides && (
          <aside className="w-80 h-full bg-zinc-950 border-l border-zinc-800 flex flex-col shrink-0 z-20">
            <div className="flex items-center justify-between p-4 border-b border-zinc-800">
              <h3 className="text-white font-semibold text-sm">Slides Timeline</h3>
              <button
                onClick={() => setShowSlides(false)}
                className="text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {slides.length === 0 ? (
                <p className="text-zinc-500 text-sm text-center py-4">No slides available.</p>
              ) : (
                slides.map((slide: any, idx: number) => {
                  const imgUrl = slide.img?.baseUrl + slide.img?.key;
                  return (
                    <div
                      key={slide._id || idx}
                      className="bg-zinc-900 rounded-xl overflow-hidden border border-zinc-800 relative group"
                    >
                      <img
                        src={imgUrl}
                        alt={`Slide ${idx + 1}`}
                        className="w-full h-auto object-cover"
                        loading="lazy"
                      />
                      <div className="absolute top-2 left-2 bg-black/70 backdrop-blur-md text-white text-[11px] px-2 py-0.5 rounded font-medium">
                        Slide {idx + 1}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
