import { useSiteNotice } from "../../ui/useSiteNotice";
import { useState } from "react";
import { phoneDemo } from "./demo";
import { uiText as t } from "../../ui/siteLanguage";
export function Workshop() {
  const [message, setMessage] = useSiteNotice();
  const [order, setOrder] = useState<number[]>([]);
  return (
    <div className="tour-form install-order" data-tour="install-order">
      {[2, 0, 1].map((i) => (
        <button
          key={i}
          data-tour={"install-" + i}
          disabled={order.includes(i)}
          onClick={() => {
            if (i !== order.length) {
              setOrder([]);
              setMessage({ key: "ui.tryADifferentOrder" });
              return;
            }
            setOrder([...order, i]);
            setMessage(undefined);
          }}
        >
          {order.includes(i) && i + 1 + ". "}
          {t(["ui.openWithMinecraft", "ui.waitForImport", "ui.enablePacksInTheWorld"][i])}
        </button>
      ))}
      <small>{message}</small>
      {phoneDemo && <p>{t("tour.phone.openFile")}</p>}
    </div>
  );
}
