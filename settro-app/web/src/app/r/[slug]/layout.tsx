export default function GeneratedWebsiteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // This layout removes the default app styling for generated websites
  // The generated HTML includes its own complete styling
  return <>{children}</>;
}
