import { Nav } from "@/components/ui/Nav";
import { UserModeToggle } from "@/components/ui/UserModeToggle";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen" style={{ background: "#0A0B0F" }}>
      <main className="max-w-lg mx-auto px-4 pt-6 pb-20">{children}</main>
      <Nav />
      <UserModeToggle />
    </div>
  );
}
