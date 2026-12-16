"use client";

import { useId, useState } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Search, ChevronLeft, ChevronRight, Copy } from "lucide-react";
import Link from "next/link";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;
export function IconButton({
  label,
  children,
  ...props
}: ButtonProps & { label: string }) {
  return (
    <button
      type="button"
      {...props}
      aria-label={label}
      className={"ui-button ui-icon " + (props.className ?? "")}
    >
      {children}
    </button>
  );
}
export function PrimaryButton(props: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={"ui-button ui-primary " + (props.className ?? "")}
    />
  );
}
export function SecondaryButton(props: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={"ui-button " + (props.className ?? "")}
    />
  );
}
export function SearchInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="module-search">
      <Search size={16} />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
export function FilterBar({
  children,
  label = "Filters",
}: {
  children: ReactNode;
  label?: string;
}) {
  return (
    <div role="group" aria-label={label} className="ui-filter">
      {children}
    </div>
  );
}
export function SegmentedControl<T extends string>({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={label} className="ui-segments">
      {choices.map((choice) => (
        <label key={choice.value}>
          <input
            type="radio"
            name={id}
            checked={choice.value === value}
            onChange={() => onChange(choice.value)}
          />
          <span>{choice.label}</span>
        </label>
      ))}
    </div>
  );
}
export function Tabs({
  label,
  items,
  current,
}: {
  label: string;
  items: readonly { href: string; title: string }[];
  current: string;
}) {
  return (
    <nav aria-label={label} className="section-tabs">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.href === current ? "page" : undefined}
        >
          {item.title}
        </Link>
      ))}
    </nav>
  );
}
export function Pagination({
  page,
  pages,
  onChange,
}: {
  page: number;
  pages: number;
  onChange: (page: number) => void;
}) {
  if (pages < 2) return null;
  return (
    <nav aria-label="Pagination" className="ui-row">
      <IconButton
        label="Previous page"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        <ChevronLeft />
      </IconButton>
      <span>
        Page {page} of {pages}
      </span>
      <IconButton
        label="Next page"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        <ChevronRight />
      </IconButton>
    </nav>
  );
}
export function Toast({ children }: { children: ReactNode }) {
  return (
    <span role="status" aria-live="polite" className="ui-toast">
      {children}
    </span>
  );
}
export function CopyButton({ text }: { text: string }) {
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Copied");
    } catch {
      setMessage("Select the text to copy it manually.");
    }
  }
  return (
    <span className="ui-copy">
      <IconButton label="Copy text" onClick={copy}>
        <Copy size={15} />
      </IconButton>
      <Toast>{message}</Toast>
    </span>
  );
}
export function CodeBlock({
  code,
  label = "Code",
}: {
  code: string;
  label?: string;
}) {
  return (
    <figure className="ui-data ui-card">
      <figcaption className="ui-row">
        {label}
        <CopyButton text={code} />
      </figcaption>
      <pre className="ui-code">
        <code>{code}</code>
      </pre>
    </figure>
  );
}
