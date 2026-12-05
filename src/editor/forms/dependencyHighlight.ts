import { create } from "zustand";

export const useDependencyHighlight = create<{ id: string | null }>(() => ({ id: null }));
