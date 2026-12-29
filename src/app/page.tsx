import { APP_DESCRIPTION, APP_TITLE } from "@/constants/app";

export default function HomePage() {
  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-semibold">{APP_TITLE}</h1>
      <p className="mt-2">{APP_DESCRIPTION}</p>
    </main>
  );
}
