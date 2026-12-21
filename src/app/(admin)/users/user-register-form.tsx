"use client";

import { useActionState, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import dynamic from "next/dynamic";
import {
  defaultCountries,
  parseCountry,
  type CountryIso2,
} from "react-international-phone";
import "react-international-phone/style.css";
import { registerUserAction, type UserFormState } from "./actions";
import { playUiSound } from "../sound-ui";

const PhoneInput = dynamic(
  () =>
    import("react-international-phone").then((module) => module.PhoneInput),
  { ssr: false },
);

const initialState: UserFormState = {
  status: "idle",
  message: "",
};

const SPANISH_SPEAKING_ISO2 = new Set<CountryIso2>([
  "ar", "bo", "cl", "co", "cr", "cu", "do", "ec", "sv", "gq",
  "gt", "hn", "mx", "ni", "pa", "py", "pe", "pr", "es", "uy", "ve", "us",
]);

const SPANISH_SPEAKING_COUNTRIES = defaultCountries.filter((country) => {
  const { iso2 } = parseCountry(country);
  return SPANISH_SPEAKING_ISO2.has(iso2);
});

const TIMEZONE_SUGGESTIONS = [
  "America/Bogota",
  "America/Mexico_City",
  "America/Lima",
  "America/Santiago",
  "America/Buenos_Aires",
  "America/Caracas",
  "America/Guayaquil",
  "America/La_Paz",
  "America/Montevideo",
  "America/Asuncion",
  "America/Panama",
  "America/Costa_Rica",
  "America/Guatemala",
  "America/Santo_Domingo",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Europe/Madrid",
  "UTC",
];

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-primary" disabled={pending}>
      {pending ? "Registrando..." : "Registrar usuario"}
    </button>
  );
}

export function UserRegisterForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [phone, setPhone] = useState("");
  const [state, formAction] = useActionState<UserFormState, FormData>(
    async (prev, formData) => {
      const result = await registerUserAction(prev, formData);
      if (result.status === "success") {
        formRef.current?.reset();
        setPhone("");
        // Keep the "active" default checked after reset.
        const active = formRef.current?.elements.namedItem(
          "is_active",
        ) as HTMLInputElement | null;
        if (active) active.checked = true;
        playUiSound("success");
      } else if (result.status === "error") {
        playUiSound("error");
      }
      return result;
    },
    initialState,
  );

  return (
    <section className="panel" aria-labelledby="register-user-title">
      <div className="panel-header">
        <div>
          <p className="page-eyebrow" style={{ marginBottom: 8 }}>
            Nuevo usuario
          </p>
          <h2 className="panel-title" id="register-user-title">
            Registrar usuario
          </h2>
          <p className="panel-sub">
            Guarda el contacto de WhatsApp y su zona horaria. Luego podrás
            inscribirlo en un curso.
          </p>
        </div>
      </div>

      <div className="panel-body">
        <form ref={formRef} action={formAction} className="user-form">
          <div className="form-grid">
            <div className="field">
              <label className="label" htmlFor="user-name">
                Nombre <span aria-hidden="true">*</span>
              </label>
              <input
                id="user-name"
                name="name"
                type="text"
                className="input"
                placeholder="Ej. María Pérez"
                required
                maxLength={120}
                autoComplete="name"
              />
            </div>

            <div className="field">
              <label className="label" htmlFor="user-phone">
                Número de WhatsApp <span aria-hidden="true">*</span>
              </label>
              <div className="phone-picker-wrap">
                <PhoneInput
                  defaultCountry="co"
                  value={phone}
                  onChange={(value) => setPhone(value)}
                  countries={SPANISH_SPEAKING_COUNTRIES}
                  preferredCountries={["co", "mx", "es", "ar", "pe", "cl"] as CountryIso2[]}
                  inputProps={{
                    id: "user-phone",
                    name: "whatsapp_phone",
                    required: true,
                    autoComplete: "tel",
                    className: "input phone-input-field",
                  }}
                />
              </div>
              <p className="field-help">
                Selecciona el país (hispanohablantes) e ingresa el número. Debe ser único.
              </p>
            </div>

            <div className="field">
              <label className="label" htmlFor="user-timezone">
                Zona horaria <span aria-hidden="true">*</span>
              </label>
              <input
                id="user-timezone"
                name="timezone"
                type="text"
                className="input"
                placeholder="Ej. America/Bogota"
                required
                maxLength={80}
                list="timezone-suggestions"
                autoComplete="off"
              />
              <datalist id="timezone-suggestions">
                {TIMEZONE_SUGGESTIONS.map((tz) => (
                  <option key={tz} value={tz} />
                ))}
              </datalist>
              <p className="field-help">
                Usa un identificador IANA (ej. <code>America/Bogota</code>).
              </p>
            </div>

            <div className="field">
              <span className="label">Estado</span>
              <label className="checkbox-row" htmlFor="user-active">
                <input
                  id="user-active"
                  name="is_active"
                  type="checkbox"
                  defaultChecked
                />
                <span>
                  Usuario activo
                  <small>Puede recibir lecciones programadas.</small>
                </span>
              </label>
              <label className="checkbox-row" htmlFor="user-opted-in">
                <input id="user-opted-in" name="opted_in" type="checkbox" />
                <span>
                  Opt-in confirmado
                  <small>Autorizó recibir mensajes por WhatsApp.</small>
                </span>
              </label>
            </div>
          </div>

          {state.status !== "idle" && (
            <div
              className={`notice ${
                state.status === "success" ? "notice-success" : "notice-error"
              }`}
              role={state.status === "error" ? "alert" : "status"}
              aria-live="polite"
            >
              <span aria-hidden="true">
                {state.status === "success" ? "✓" : "!"}
              </span>
              <span>{state.message}</span>
            </div>
          )}

          <div className="form-actions">
            <SubmitButton />
            <p className="field-help" style={{ margin: 0 }}>
              <span aria-hidden="true">*</span> Campos obligatorios.
            </p>
          </div>
        </form>
      </div>
    </section>
  );
}
