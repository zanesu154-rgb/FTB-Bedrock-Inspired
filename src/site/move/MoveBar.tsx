import { useState } from "react";
import { uiText } from "../../i18n/messages";
import { MOVE_FROM, MOVE_TO, siteName } from "./config";
import { movedHere } from "./start";

/** One line above the editor: a reminder on the old address, the result on the new one. */
export function MoveBar() {
  const [arrived, setArrived] = useState(() => MOVE_FROM ? new URLSearchParams(location.search).get("moved") : null);
  if (MOVE_TO) return <div className="update-banner" role="status">
    <a href="?move=start">{uiText("move.bar", { site: siteName(MOVE_TO) })}</a>
  </div>;
  if (arrived === null) return null;
  const count = Number(arrived);
  return <div className="update-banner" role="status">
    <span>{count > 0 ? uiText("move.arrived", { n: count }) : uiText(arrived === "none" ? "move.none" : "move.nothing")}</span>
    <button type="button" aria-label={uiText("ui.close")} onClick={() => {
      const url = new URL(location.href);
      url.searchParams.delete("moved");
      history.replaceState(history.state, "", url);
      setArrived(null);
    }}>×</button>
  </div>;
}

/** In the menu of the new address, until something has been brought over. */
export const BringProjects = () => MOVE_FROM && !movedHere()
  ? <a className="tree-btn" href={MOVE_FROM + "?move=start"}>{uiText("move.bring")}</a> : null;
