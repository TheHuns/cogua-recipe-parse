type MessageProps = { text: string };

export function ErrorMessage({ text }: MessageProps) {
  return (
    <p role="alert" className="rounded-card border border-alert bg-warning-tint px-4 py-3 text-alert">
      {text}
    </p>
  );
}
