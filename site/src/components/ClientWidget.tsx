"use client";
import { useEffect, useState } from "react";
import { appPlatform } from "@/lib/app";
import { addWidget, widgetInfo } from "@/lib/widgetsDevice";
import { useLang } from "./Lang";

/** Under a client's appointments, only inside the app: puts the next one on the home screen. */
export function ClientWidget() {
  const el = useLang() === "el";
  const [can, setCan] = useState<boolean | null>(null);
  useEffect(() => { void widgetInfo().then((i) => i && setCan(i.canAdd)); }, []);
  if (can === null) return null;
  return (
    <div className="card mx-auto mt-4 flex max-w-md items-center justify-between gap-4 p-5 text-left">
      <div>
        <div className="font-medium">{el ? "Το ραντεβού στην αρχική οθόνη" : "Appointment on the home screen"}</div>
        <p className="mt-1 text-sm text-muted">{can ? (el ? "Ένα μικρό widget με το επόμενο ραντεβού." : "A small widget with the next appointment.")
          : appPlatform() === "ios" ? (el ? "Παρατεταμένο πάτημα στην αρχική οθόνη, Επεξεργασία, Προσθήκη widget, Emily." : "Hold the home screen, then Edit, Add Widget, Emily.")
          : (el ? "Παρατεταμένο πάτημα στην αρχική οθόνη, Widget, Emily." : "Hold the home screen, then Widgets, Emily.")}</p>
      </div>
      {can && <button type="button" onClick={() => void addWidget("client")} className="btn-ghost min-h-11 shrink-0">{el ? "Προσθήκη" : "Add"}</button>}
    </div>
  );
}
