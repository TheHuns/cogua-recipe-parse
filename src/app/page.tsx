import { RunViewer } from "@/components/run-viewer";
import { APP_DESCRIPTION, APP_TITLE } from "@/constants/app";

export default function HomePage() {
  return (
    <>
      <header className="bg-dark px-4 py-12 text-dark-text sm:px-6">
        <div className="mx-auto max-w-page">
          <h1 className="font-display text-h1 font-semibold">{APP_TITLE}</h1>
          <p className="mt-3 max-w-lede text-lede text-dark-muted">{APP_DESCRIPTION}</p>
        </div>
      </header>
      <main className="px-4 py-8 sm:px-6">
        <div className="mx-auto max-w-page">
          <RunViewer />
        </div>
      </main>
    </>
  );
}
