"use client";

import type { ReactElement, ReactNode } from "react";
import * as Modal from "@radix-ui/react-dialog";
import * as Pop from "@radix-ui/react-popover";
import * as Menu from "@radix-ui/react-dropdown-menu";
import * as Tip from "@radix-ui/react-tooltip";
import { X } from "lucide-react";
import { IconButton } from "./controls";

type ModalProps = {
  title: string;
  trigger: ReactElement;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};
function ModalSurface({
  title,
  trigger,
  children,
  open,
  onOpenChange,
  drawer = false,
}: ModalProps & { drawer?: boolean }) {
  return (
    <Modal.Root open={open} onOpenChange={onOpenChange}>
      <Modal.Trigger asChild>{trigger}</Modal.Trigger>
      <Modal.Portal>
        <Modal.Overlay className="tf-scope ui-backdrop" />
        <Modal.Content
          onOpenAutoFocus={(e) => {
            const input = (
              e.target as HTMLElement
            ).querySelector<HTMLInputElement>('input[type="search"]');
            if (input) {
              e.preventDefault();
              input.focus();
            }
          }}
          aria-describedby={undefined}
          className={
            "tf-scope ui-glass ui-overlay " +
            (drawer ? "ui-drawer" : "ui-dialog")
          }
        >
          <div className="ui-row">
            <Modal.Title className="ui-section-title">{title}</Modal.Title>
            <Modal.Close asChild>
              <IconButton label={drawer ? "Close navigation" : "Close dialog"}>
                <X size={16} />
              </IconButton>
            </Modal.Close>
          </div>
          {children}
        </Modal.Content>
      </Modal.Portal>
    </Modal.Root>
  );
}
export function Dialog(props: ModalProps) {
  return <ModalSurface {...props} />;
}
export function Drawer(props: ModalProps) {
  return <ModalSurface {...props} drawer />;
}
export function Popover({
  trigger,
  label,
  children,
}: {
  trigger: ReactElement;
  label: string;
  children: ReactNode;
}) {
  return (
    <Pop.Root>
      <Pop.Trigger asChild>{trigger}</Pop.Trigger>
      <Pop.Portal>
        <Pop.Content
          aria-label={label}
          sideOffset={6}
          collisionPadding={10}
          className="tf-scope ui-glass ui-popup"
        >
          {children}
        </Pop.Content>
      </Pop.Portal>
    </Pop.Root>
  );
}
export function Dropdown({
  trigger,
  items,
}: {
  trigger: ReactElement;
  items: readonly { label: string; onSelect: () => void }[];
}) {
  return (
    <Menu.Root>
      <Menu.Trigger asChild>{trigger}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          sideOffset={6}
          collisionPadding={10}
          className="tf-scope ui-glass ui-popup"
        >
          {items.map((item) => (
            <Menu.Item
              className="ui-menu-item"
              key={item.label}
              onSelect={item.onSelect}
            >
              {item.label}
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
export function Tooltip({
  trigger,
  text,
}: {
  trigger: ReactElement;
  text: string;
}) {
  return (
    <Tip.Provider delayDuration={350}>
      <Tip.Root>
        <Tip.Trigger asChild>{trigger}</Tip.Trigger>
        <Tip.Portal>
          <Tip.Content sideOffset={5} className="tf-scope ui-glass ui-tip">
            {text}
          </Tip.Content>
        </Tip.Portal>
      </Tip.Root>
    </Tip.Provider>
  );
}
