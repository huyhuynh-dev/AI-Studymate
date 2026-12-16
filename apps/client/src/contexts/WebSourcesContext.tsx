"use client";

import React, { createContext, useContext } from "react";
import { ToastViewport } from "@/components/ui/Toast";
import { useWebSources } from "@/hooks/useWebSources";

export type WebSourcesContextValue = ReturnType<typeof useWebSources>;

const WebSourcesContext = createContext<WebSourcesContextValue | null>(null);

export function WebSourcesProvider({
  conversationId,
  modalSlot,
  children,
}: {
  conversationId?: string | null;
  modalSlot?: React.ReactNode;
  children: React.ReactNode;
}) {
  const value = useWebSources(conversationId);

  return (
    <WebSourcesContext.Provider value={value}>
      {children}
      {modalSlot}
      <ToastViewport
        toast={value.toast.toast}
        onDismiss={value.toast.dismiss}
        onPause={value.toast.pause}
        onResume={value.toast.resume}
      />
    </WebSourcesContext.Provider>
  );
}

export function useWebSourcesContext(): WebSourcesContextValue {
  const ctx = useContext(WebSourcesContext);
  if (!ctx) {
    throw new Error(
      "useWebSourcesContext phải được sử dụng bên trong WebSourcesProvider.",
    );
  }
  return ctx;
}

export function useOptionalWebSourcesContext(): WebSourcesContextValue | null {
  return useContext(WebSourcesContext);
}
