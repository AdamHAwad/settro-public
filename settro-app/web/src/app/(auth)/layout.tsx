import Image from "next/image";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div
      className="min-h-screen bg-background flex flex-col items-center p-4 py-8 relative auth-dot-grid"
    >
      {/* Gradient orb */}
      <div className="pointer-events-none fixed inset-0 auth-gradient-orb" />
      {/* Logo */}
      <div className="flex justify-center mb-8">
        <div className="flex items-center gap-2">
          <Image
            src="/final-logo-white.svg"
            alt="Settro"
            width={40}
            height={40}
            className="w-10 h-10 rounded-xl dark:brightness-100 brightness-0"
          />
          <span className="text-2xl font-bold text-text-primary">Settro</span>
        </div>
      </div>
      {/* Children control their own max-width */}
      <div className="w-full flex justify-center">
        {children}
      </div>
    </div>
  );
}
