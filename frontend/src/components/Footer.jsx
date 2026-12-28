import { Link } from "react-router-dom";
import { GraduationCap } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function Footer() {
  const { user } = useAuth();
  const year = new Date().getFullYear();

  return (
    <footer className="mt-16 border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-4 lg:px-8">
        <div className="md:col-span-2">
          <Link to="/" className="flex items-center gap-2 font-bold tracking-tight">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <GraduationCap className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-lg">
              YoursMedia<span className="text-indigo-600 dark:text-indigo-400">.cloud</span>
            </span>
          </Link>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            A student document and resource portal. Find study notes, guides and revision material. Preview files online and
            download what you need.
          </p>
        </div>

        <div>
          <h3 className="text-sm font-semibold">Explore</h3>
          <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-400">
            <li>
              <Link to="/documents" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                All resources
              </Link>
            </li>
            <li>
              <Link to="/documents?sort=popular" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                Most popular
              </Link>
            </li>
            <li>
              <Link to="/documents?featured=1" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                Featured resources
              </Link>
            </li>
            <li>
              <Link to="/documents?sort=trending" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                Trending this month
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-semibold">Your account</h3>
          <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-400">
            {user ? (
              <>
                <li>
                  <Link to="/profile" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                    My profile
                  </Link>
                </li>
                <li>
                  <Link to="/bookmarks" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                    Bookmarks and collections
                  </Link>
                </li>
                <li>
                  <Link to="/history" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                    Download history
                  </Link>
                </li>
                {user.role === "admin" && (
                  <li>
                    <Link to="/admin" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                      Admin dashboard
                    </Link>
                  </li>
                )}
              </>
            ) : (
              <>
                <li>
                  <Link to="/login" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                    Sign in
                  </Link>
                </li>
                <li>
                  <Link to="/register" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                    Create a student account
                  </Link>
                </li>
                <li>
                  <Link to="/documents" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                    Browse without an account
                  </Link>
                </li>
              </>
            )}
          </ul>
        </div>
      </div>
      <div className="border-t border-slate-200 px-4 py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        © {year} YoursMedia.cloud — Student Document &amp; Resource Portal.
      </div>
    </footer>
  );
}
