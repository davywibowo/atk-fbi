import { requireProfile } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/permissions";
import { NameForm, PasswordForm } from "./profile-forms";

export const metadata = { title: "Profil — ATK Management System" };

export default async function ProfilePage() {
  const profile = await requireProfile();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Profil Saya</h1>
        <p className="text-sm text-slate-500">Kelola data akun dan kata sandi Anda.</p>
      </div>

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Email</dt>
            <dd className="font-medium text-slate-900">{profile.email}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Peran</dt>
            <dd className="font-medium text-slate-900">{ROLE_LABEL[profile.role]}</dd>
          </div>
        </dl>
        <hr className="border-slate-100" />
        <NameForm defaultName={profile.fullName} />
      </section>

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-900">Ubah kata sandi</h2>
        <PasswordForm />
      </section>
    </div>
  );
}
