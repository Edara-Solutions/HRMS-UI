import { Fragment, type ReactNode, useId, useState } from "react";
import type { z } from "zod";

import { Button } from "./button";
import { Input } from "./input";
import { Label } from "./label";

export interface SchemaField {
  name: string;
  label: string;
  type?: "text" | "email" | "number" | "datetime-local" | "checkbox" | "textarea";
  options?: readonly { value: string; label: string }[];
  value?: string | boolean;
  required?: boolean;
  nullable?: boolean;
  section?: string;
  control?: ReactNode;
}
interface Props {
  schema: z.ZodTypeAny;
  fields: readonly SchemaField[];
  label: string;
  invalidLabel: string;
  disabled?: boolean;
  changedOnly?: boolean;
  serverInvalidFields?: readonly string[];
  onSubmit: (body: unknown) => void;
  onCancel?: () => void;
  cancelLabel?: string;
  cancelDisabled?: boolean;
  children?: ReactNode;
}
/** A schema-validated form with an explicit field whitelist; transport stays with its owner. */
export function SchemaForm({
  schema,
  fields,
  label,
  invalidLabel,
  disabled,
  changedOnly,
  serverInvalidFields,
  onSubmit,
  onCancel,
  cancelLabel,
  cancelDisabled,
  children,
}: Props) {
  const id = useId();
  const [invalid, setInvalid] = useState(false);
  const [rejected, setRejected] = useState<ReadonlySet<string>>(new Set());
  const serverRejected = new Set(serverInvalidFields);
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (disabled) return;
        const form = new FormData(event.currentTarget);
        const body: Record<string, unknown> = {};
        for (const field of fields) {
          const raw =
            field.type === "checkbox" ? form.has(field.name) : String(form.get(field.name) ?? "");
          if (changedOnly && raw === (field.value ?? (field.type === "checkbox" ? false : "")))
            continue;
          if (raw === "" && !field.required && !field.nullable) continue;
          let value: unknown = raw;
          if (field.type === "number" && raw !== "") value = Number(raw);
          if (field.type === "datetime-local" && typeof raw === "string" && raw) {
            const instant = new Date(raw);
            value = Number.isFinite(instant.getTime()) ? instant.toISOString() : raw;
          }
          if (field.nullable && raw === "") value = null;
          const [parent, child] = field.name.split(".");
          if (child) {
            const group = body[parent];
            body[parent] = { ...(typeof group === "object" && group ? group : {}), [child]: value };
          } else body[field.name] = value;
        }
        const parsed = schema.safeParse(body);
        setInvalid(!parsed.success);
        setRejected(
          parsed.success
            ? new Set()
            : new Set(parsed.error.issues.map((issue) => issue.path.join("."))),
        );
        if (parsed.success) onSubmit(parsed.data);
      }}
    >
      {fields.map((field) => (
        <Fragment key={field.name}>
          {field.section && (
            <h3 className="sm:col-span-2 border-b border-[var(--color-border)] pb-2 text-sm font-semibold text-[var(--color-text)]">
              {field.section}
            </h3>
          )}
          <div className="min-w-0 space-y-1.5">
            {!field.control && <Label htmlFor={`${id}-${field.name}`}>{field.label}</Label>}
            {field.control ??
              (field.options ? (
                <select
                  id={`${id}-${field.name}`}
                  name={field.name}
                  aria-label={field.label}
                  required={field.required}
                  defaultValue={String(field.value ?? "")}
                  disabled={disabled}
                  aria-invalid={rejected.has(field.name) || serverRejected.has(field.name)}
                  className="min-w-0 max-w-full w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-2"
                >
                  {!field.required && <option value="">—</option>}
                  {field.options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : field.type === "textarea" ? (
                <textarea
                  id={`${id}-${field.name}`}
                  name={field.name}
                  aria-label={field.label}
                  required={field.required}
                  defaultValue={String(field.value ?? "")}
                  disabled={disabled}
                  aria-invalid={rejected.has(field.name) || serverRejected.has(field.name)}
                  className="min-w-0 max-w-full w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-2"
                />
              ) : field.type === "checkbox" ? (
                <input
                  id={`${id}-${field.name}`}
                  name={field.name}
                  aria-label={field.label}
                  required={field.required}
                  type="checkbox"
                  defaultChecked={field.value === true}
                  disabled={disabled}
                />
              ) : (
                <Input
                  id={`${id}-${field.name}`}
                  name={field.name}
                  aria-label={field.label}
                  required={field.required}
                  type={field.type ?? "text"}
                  defaultValue={String(field.value ?? "")}
                  disabled={disabled}
                  aria-invalid={rejected.has(field.name) || serverRejected.has(field.name)}
                />
              ))}
          </div>
        </Fragment>
      ))}
      {children}
      {invalid && (
        <p role="alert" className="sm:col-span-2">
          {invalidLabel}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">
        {onCancel && (
          <Button
            type="button"
            intent="dismissive"
            disabled={cancelDisabled ?? disabled}
            onClick={onCancel}
          >
            {cancelLabel}
          </Button>
        )}
        <Button type="submit" intent={onCancel ? "cta" : "action"} disabled={disabled}>
          {label}
        </Button>
      </div>
    </form>
  );
}
