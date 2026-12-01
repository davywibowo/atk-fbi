import { AppShell } from "@/components/app-shell";
import { requireProfile } from "@/lib/auth";
import { NAV_ITEMS, ROLE_LABEL } from "@/lib/permissions";
import { logoutAction } from "./actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Lapisan kedua setelah middleware: tanpa profil aktif → ke /login
  const profile = await requireProfile();

  const items = NAV_ITEMS.filter((i) => i.roles.includes(profile.role)).map(
    ({ href, label, icon }) => ({ href, label, icon })
  );

  return (
    <AppShell
      items={items}
      user={{
        name: profile.fullName || profile.email,
        email: profile.email,
        roleLabel: ROLE_LABEL[profile.role],
      }}
      logoutAction={logoutAction}
    >
      {children}
    </AppShell>
  );
}
