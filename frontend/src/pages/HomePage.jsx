import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, BookOpen, Download, FolderOpen, Search, Sparkles, Star, Users } from "lucide-react";
import { api } from "../lib/api";
import { formatNumber } from "../lib/format";
import { useAuth } from "../context/AuthContext";
import DocumentCard from "../components/DocumentCard";
import { EmptyState, ErrorBanner, SkeletonCard } from "../components/ui";

export default function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [overview, setOverview] = useState(null);
  const [featured, setFeatured] = useState([]);
  const [recent, setRecent] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [term, setTerm] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([
      api("/api/stats/overview"),
      api("/api/documents/featured?limit=4"),
      api("/api/documents/recent?limit=8"),
      api("/api/categories"),
    ])
      .then(([stats, featuredData, recentData, categoryData]) => {
        if (!active) return;
        setOverview(stats);
        setFeatured(featuredData.items || []);
        setRecent(recentData.items || []);
        setCategories(categoryData.categories || []);
      })
      .catch((err) => {
        if (active) setError(err.message || "Could not load the home page.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const submitSearch = (event) => {
    event.preventDefault();
    const query = term.trim();
    navigate(query ? `/documents?q=${encodeURIComponent(query)}` : "/documents");
  };

  const stats = [
    { label: "Resources", value: overview?.documents, icon: BookOpen },
    { label: "Downloads", value: overview?.downloads, icon: Download },
    { label: "Categories", value: overview?.categories, icon: FolderOpen },
    { label: "Students", value: overview?.students, icon: Users },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-14 px-4 py-8 sm:px-6 lg:px-8">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-violet-700 px-6 py-12 text-white sm:px-10 sm:py-16 lg:px-14">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-violet-400/20 blur-2xl" aria-hidden="true" />
        <div className="relative max-w-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Student Document &amp; Resource Portal
          </span>
          <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl lg:text-5xl">
            Every study resource you need, in one place.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-indigo-100 sm:text-lg">
            Search lecture notes, guides and revision packs. Preview files online, save your favourites and download what you
            need.
          </p>
          <form onSubmit={submitSearch} className="mt-7 flex flex-col gap-2 sm:flex-row" role="search">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                value={term}
                onChange={(event) => setTerm(event.target.value)}
                placeholder="Search by title, subject or keyword"
                aria-label="Search resources"
                className="h-12 w-full rounded-xl border-0 bg-white pl-10 pr-3 text-sm text-slate-900 placeholder-slate-400 shadow-lg focus:outline-none focus:ring-2 focus:ring-white/70"
              />
            </div>
            <button
              type="submit"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-slate-900 px-6 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
            >
              Search <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
          {!user && (
            <p className="mt-4 text-sm text-indigo-100">
              New here?{" "}
              <Link to="/register" className="font-semibold text-white underline underline-offset-2">
                Create a free student account
              </Link>{" "}
              to download and save resources.
            </p>
          )}
        </div>
      </section>

      {error && <ErrorBanner message={error} onRetry={() => setReloadKey((key) => key + 1)} />}

      {/* Stats */}
      <section aria-label="Portal statistics" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="card flex items-center gap-4 p-5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-2xl font-bold leading-none">{loading || !overview ? "—" : formatNumber(item.value)}</p>
                <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{item.label}</p>
              </div>
            </div>
          );
        })}
      </section>

      {/* Categories */}
      {categories.length > 0 && (
        <section aria-labelledby="home-categories">
          <div className="mb-5 flex items-end justify-between gap-4">
            <div>
              <h2 id="home-categories" className="section-title">
                Browse by subject
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Start with a subject and narrow down to a topic.</p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((category) => (
              <Link
                key={category.id}
                to={`/documents?category=${encodeURIComponent(category.slug)}`}
                className="card group p-5 transition-shadow hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-base font-semibold group-hover:text-indigo-700 dark:group-hover:text-indigo-300">
                    {category.name}
                  </h3>
                  <span className="badge bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {category.document_count} {category.document_count === 1 ? "resource" : "resources"}
                  </span>
                </div>
                {category.description && (
                  <p className="mt-1.5 line-clamp-2 text-sm text-slate-600 dark:text-slate-400">{category.description}</p>
                )}
                {category.children?.length > 0 && (
                  <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                    {category.children.map((child) => child.name).join(" · ")}
                  </p>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Featured */}
      <section aria-labelledby="home-featured">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <h2 id="home-featured" className="section-title flex items-center gap-2">
              <Star className="h-5 w-5 text-amber-500" aria-hidden="true" /> Featured resources
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Hand picked material selected by the portal team.</p>
          </div>
          <Link to="/documents?featured=1" className="link hidden shrink-0 text-sm sm:inline-flex">
            View all featured
          </Link>
        </div>
        {loading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((item) => (
              <SkeletonCard key={item} />
            ))}
          </div>
        ) : featured.length === 0 ? (
          <EmptyState
            icon={Star}
            title="No featured resources yet"
            message="New resources are added often. Browse the full library to see everything that is available."
            action={
              <Link to="/documents" className="btn-primary">
                Browse all resources
              </Link>
            }
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {featured.map((doc) => (
              <DocumentCard key={doc.id} doc={doc} />
            ))}
          </div>
        )}
      </section>

      {/* Recently added */}
      <section aria-labelledby="home-recent">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <h2 id="home-recent" className="section-title">
              Recently added
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">The newest documents in the library.</p>
          </div>
          <Link to="/documents" className="link hidden shrink-0 text-sm sm:inline-flex">
            View all resources
          </Link>
        </div>
        {loading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((item) => (
              <SkeletonCard key={item} />
            ))}
          </div>
        ) : recent.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No resources published yet"
            message="The portal team has not published any documents. Check back soon."
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {recent.map((doc) => (
              <DocumentCard key={doc.id} doc={doc} />
            ))}
          </div>
        )}
      </section>

      {/* CTA */}
      {!user && (
        <section className="card flex flex-col items-start justify-between gap-5 p-6 sm:flex-row sm:items-center sm:p-8">
          <div>
            <h2 className="text-xl font-bold">Save resources and keep your download history</h2>
            <p className="mt-1.5 max-w-xl text-sm text-slate-600 dark:text-slate-400">
              A free student account lets you bookmark documents, build collections and download files in one click.
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Link to="/register" className="btn-primary">
              Create account
            </Link>
            <Link to="/login" className="btn-secondary">
              Sign in
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
