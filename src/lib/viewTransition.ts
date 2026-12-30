import { createContext, useContext } from "react";

export const ViewReadyContext = createContext(true);

export function useViewReady() {
  return useContext(ViewReadyContext);
}
