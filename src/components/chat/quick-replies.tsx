"use client";

import { useEffect, useState } from "react";
import { MessageSquareText } from "lucide-react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { actionMenuItem } from "@/components/ui/action-menu";

const defaults = [
  "Link is live: {url}",
  "Received, will check today",
  "Please restore the link: {url}",
  "Thanks!",
];

export function QuickReplies({
  userId,
  url,
  request,
  insert,
}: {
  userId: string;
  url?: string | null;
  request?: number;
  insert: (message: string) => void;
}) {
  const key = "collabio:quick-replies:" + userId;
  const [templates, setTemplates] = useState(defaults);
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState("");
  useEffect(() => {
    setTemplates(defaults);
    try {
      const items: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
      if (
        Array.isArray(items) &&
        items.every((item) => typeof item === "string")
      )
        setTemplates(items.slice(0, 10));
    } catch {
      /* Optional storage. */
    }
  }, [key]);

  return (
    <>
      <Menu.Root>
        <Menu.Trigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            title="Quick replies"
            aria-label="Quick replies"
          >
            <MessageSquareText size={17} />
          </Button>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            side="top"
            sideOffset={6}
            className="os-card z-[55] w-64 p-1"
          >
            {templates.map((template, index) => (
              <Menu.Item
                key={index}
                className={actionMenuItem}
                onSelect={() =>
                  insert(
                    template
                      .replaceAll("{url}", () => url || "{url}")
                      .replaceAll("{request}", () =>
                        request ? "#" + request : "{request}",
                      ),
                  )
                }
              >
                <span className="truncate">{template}</span>
              </Menu.Item>
            ))}
            <Menu.Item
              className={actionMenuItem}
              onSelect={() => {
                setText(templates.join("\n"));
                setEdit(true);
              }}
            >
              Edit quick replies
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      <Dialog open={edit} onOpenChange={setEdit}>
        <DialogContent
          title="Edit quick replies"
          description="Enter up to 10 replies, one per line. Use {url} or {request} to fill in the current request."
        >
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              const items = text
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean)
                .slice(0, 10);
              setTemplates(items);
              try {
                localStorage.setItem(key, JSON.stringify(items));
              } catch {
                /* Optional storage. */
              }
              setEdit(false);
            }}
          >
            <Textarea
              aria-label="Quick reply templates"
              value={text}
              rows={7}
              maxLength={5000}
              onChange={(event) => setText(event.target.value)}
            />
            <Button type="submit">Save replies</Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
