import MoruSprite from "./MoruSprite";
import styles from "./MoruEncounterScene.module.css";

export type MoruEncounterStage = "window" | "path" | "egg" | "home" | "incubator" | "hatch";

export function MoruFirstRoomScene() {
  return <div aria-hidden="true" className={styles.firstRoom} />;
}

export default function MoruEncounterScene({ stage }: { stage: MoruEncounterStage }) {
  return (
    <div className={styles.scene} data-stage={stage} aria-hidden="true">
      <div className={styles.plate}>
        <div className={styles.painting} />
        {stage === "window" ? <span className={styles.light} /> : stage === "path" ? (
          <span className={styles.rustle} />
        ) : (
          <div className={styles.subject}>
            {stage === "hatch" ? <>
              <span className={styles.shellSide} />
              <div className={styles.hatchling}><MoruSprite mood="idle" /></div>
              <span className={styles.shellBase} />
            </> : <span className={styles.egg} />}
          </div>
        )}
      </div>
    </div>
  );
}
