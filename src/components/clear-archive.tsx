"use client";

import { clearArchiveStats } from "@/app/admin/archive-actions";

export function ClearArchiveButton() {
  return (
    <form
      action={clearArchiveStats}
      onSubmit={(event) => {
        if (!window.confirm("Slet alle tal fra arkiverne? Vennerne og deres noter bliver ikke slettet.")) {
          event.preventDefault();
        }
      }}
    >
      <button className="btn btn-white !py-1.5 text-sm">Ryd arkivtal</button>
    </form>
  );
}
