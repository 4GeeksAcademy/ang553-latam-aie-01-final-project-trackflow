import type { ReactNode } from "react";
import { BackofficeHeader } from "./BackofficeHeader";
import styles from "./PilotShell.module.css";

export function PilotShell({ children }: { children: ReactNode }) {
  return (
    <div className={styles.frame}>
      <BackofficeHeader />
      <main className={styles.content}>{children}</main>
    </div>
  );
}
