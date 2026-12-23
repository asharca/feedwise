"use client";

import { createContext, useContext, useMemo, useState } from "react";

interface ChatPanelState {
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

const ChatPanelContext = createContext<ChatPanelState | null>(null);

/** Lets the navigation open the chat, which sits on the other side of the page. */
export function ChatPanelProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const value = useMemo(() => ({ open, setOpen }), [open]);
  return <ChatPanelContext.Provider value={value}>{children}</ChatPanelContext.Provider>;
}

export function useChatPanel() {
  const context = useContext(ChatPanelContext);
  if (!context) throw new Error("useChatPanel must be used inside ChatPanelProvider.");
  return context;
}
