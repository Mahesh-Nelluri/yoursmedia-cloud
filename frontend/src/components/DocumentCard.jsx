import { Link } from "react-router-dom";
import { Download, Eye, FileText, FileType2, Star } from "lucide-react";
import { formatBytes, formatDate, formatNumber } from "../lib/format";
import { Badge } from "./ui";

const FORMAT_STYLES = {
  pdf: { icon: FileText, chip: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300", label: "PDF" },
  doc: { icon: FileType2, chip: "bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300", label: "DOC" },
  docx: { icon: FileType2, chip: "bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300", label: "DOCX" },
};

export default function DocumentCard({ doc, actions }) {
  const style = FORMAT_STYLES[doc.file_type] || FORMAT_STYLES.pdf;
  const Icon = style.icon;

  return (
    <article className="card group flex h-full flex-col overflow-hidden transition-shadow hover:shadow-md">
      <Link to={`/documents/${doc.id}`} className="flex flex-1 flex-col p-5" aria-label={`Open ${doc.title}`}>
        <div className="mb-3 flex items-start justify-between gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold ${style.chip}`}>
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {style.label}
          </span>
          {doc.is_featured && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
              <Star className="h-3 w-3 fill-current" aria-hidden="true" /> Featured
            </span>
          )}
        </div>

        <h3 className="mb-1.5 line-clamp-2 text-base font-semibold leading-snug text-slate-900 group-hover:text-indigo-700 dark:text-white dark:group-hover:text-indigo-300">
          {doc.title}
        </h3>
        <p className="mb-4 line-clamp-2 flex-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          {doc.description || "No description provided."}
        </p>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
          {doc.category && <Badge color="indigo">{doc.category.name}</Badge>}
          <span>{formatBytes(doc.file_size)}</span>
          <span>{formatDate(doc.created_at)}</span>
        </div>

        <div className="mt-3 flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> {formatNumber(doc.download_count)} downloads
          </span>
          <span className="inline-flex items-center gap-1">
            <Eye className="h-3.5 w-3.5" aria-hidden="true" /> {formatNumber(doc.view_count)}
          </span>
        </div>
      </Link>
      {actions && <div className="border-t border-slate-100 px-5 py-3 dark:border-slate-800">{actions}</div>}
    </article>
  );
}
