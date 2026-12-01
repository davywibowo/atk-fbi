"use client";

import { useActionState, useEffect, useState } from "react";
import { Loader2, UserPlus } from "lucide-react";
import { Modal } from "@/components/modal";
import { btnPrimary, btnSecondary, inputClass, linkAction } from "@/components/ui";
import type { ActionState } from "@/lib/action-state";
import { ROLE_LABEL, type RoleCode } from "@/lib/permissions";
import { createUserAction, resetPasswordAction, updateUserAction } from "./actions";

export type UserRow = { id: string; full_name: string; email: string | null; role_code: RoleCode; is_active: boolean };

const ROLES = Object.keys(ROLE_LABEL) as RoleCode[];
const label = "text-sm font-medium text-slate-700";

function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>;
  if (state.success) return <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{state.success}</p>;
  return null;
}

function Buttons({ pending, onCancel, doneLabel }: { pending: boolean; onCancel: () => void; doneLabel: string }) {
  return (
    <div className="flex justify-end gap-2">
      <button type="button" onClick={onCancel} className={btnSecondary}>Tutup</button>
      <button type="submit" disabled={pending} className={btnPrimary}>
        {pending && <Loader2 className="h-4 w-4 animate-spin" />}
        {doneLabel}
      </button>
    </div>
  );
}

function CreateForm({ onClose }: { onClose: () => void }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(createUserAction, {});
  useEffect(() => {
    if (state.success) onClose();
  }, [state.success, onClose]);

  return (
    <form action={action} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="c-name" className={label}>Nama lengkap</label>
        <input id="c-name" name="fullName" required className={inputClass} />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="c-email" className={label}>Email</label>
        <input id="c-email" name="email" type="email" required autoComplete="off" className={inputClass} />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="c-role" className={label}>Peran</label>
        <select id="c-role" name="role" defaultValue="viewer" className={inputClass}>
          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="c-pass" className={label}>Kata sandi sementara</label>
        <input id="c-pass" name="password" type="password" minLength={8} required autoComplete="new-password" className={inputClass} />
        <p className="text-xs text-slate-500">Minimal 8 karakter. Pengguna dapat menggantinya di menu Profil.</p>
      </div>
      <Feedback state={state} />
      <Buttons pending={pending} onCancel={onClose} doneLabel="Buat pengguna" />
    </form>
  );
}

export function AddUserButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} className={btnPrimary}>
        <UserPlus className="h-4 w-4" /> Tambah Pengguna
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Tambah Pengguna">
        <CreateForm onClose={() => setOpen(false)} />
      </Modal>
    </>
  );
}

function EditForm({ user, isSelf, onClose }: { user: UserRow; isSelf: boolean; onClose: () => void }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(updateUserAction, {});
  useEffect(() => {
    if (state.success) onClose();
  }, [state.success, onClose]);

  return (
    <form
      action={action}
      onSubmit={(e) => {
        const active = (e.currentTarget.elements.namedItem("active") as HTMLSelectElement).value;
        if (user.is_active && active === "false" && !confirm(`Nonaktifkan ${user.full_name}? Pengguna tidak dapat masuk lagi.`)) {
          e.preventDefault();
        }
      }}
      className="space-y-4"
    >
      <input type="hidden" name="id" value={user.id} />
      <p className="text-sm text-slate-500">{user.email}</p>
      <div className="space-y-1.5">
        <label htmlFor="e-name" className={label}>Nama lengkap</label>
        <input id="e-name" name="fullName" defaultValue={user.full_name} required className={inputClass} />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="e-role" className={label}>Peran</label>
        <select id="e-role" name="role" defaultValue={user.role_code} disabled={isSelf} className={inputClass}>
          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
        {isSelf && <input type="hidden" name="role" value={user.role_code} />}
      </div>
      <div className="space-y-1.5">
        <label htmlFor="e-active" className={label}>Status</label>
        <select id="e-active" name="active" defaultValue={String(user.is_active)} disabled={isSelf} className={inputClass}>
          <option value="true">Aktif</option>
          <option value="false">Nonaktif</option>
        </select>
        {isSelf && <input type="hidden" name="active" value="true" />}
      </div>
      {isSelf && <p className="text-xs text-slate-500">Peran dan status akun Anda sendiri tidak dapat diubah.</p>}
      <Feedback state={state} />
      <Buttons pending={pending} onCancel={onClose} doneLabel="Simpan" />
    </form>
  );
}

function ResetForm({ user, onClose }: { user: UserRow; onClose: () => void }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(resetPasswordAction, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={user.id} />
      <p className="text-sm text-slate-500">Atur kata sandi baru untuk {user.full_name || user.email}.</p>
      <div className="space-y-1.5">
        <label htmlFor="r-pass" className={label}>Kata sandi baru</label>
        <input id="r-pass" name="password" type="password" minLength={8} required autoComplete="new-password" className={inputClass} />
      </div>
      <Feedback state={state} />
      <Buttons pending={pending} onCancel={onClose} doneLabel="Atur ulang" />
    </form>
  );
}

export function UserRowActions({ user, isSelf }: { user: UserRow; isSelf: boolean }) {
  const [modal, setModal] = useState<"edit" | "reset" | null>(null);
  const close = () => setModal(null);
  return (
    <div className="flex items-center justify-end gap-4">
      <button onClick={() => setModal("edit")} className={linkAction}>Edit</button>
      <button onClick={() => setModal("reset")} className={linkAction}>Reset sandi</button>
      <Modal open={modal === "edit"} onClose={close} title="Edit Pengguna">
        <EditForm user={user} isSelf={isSelf} onClose={close} />
      </Modal>
      <Modal open={modal === "reset"} onClose={close} title="Reset Kata Sandi">
        <ResetForm user={user} onClose={close} />
      </Modal>
    </div>
  );
}
