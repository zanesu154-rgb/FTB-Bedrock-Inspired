import { useState } from "react";
import { uiText as t } from "../../ui/siteLanguage";
export function Workshop() {
  const [message, setMessage] = useState("");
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
              setMessage(t("顺序不对，请重试"));
              return;
            }
            setOrder([...order, i]);
            setMessage("");
          }}
        >
          {order.includes(i) && i + 1 + ". "}
          {t(["用 Minecraft 打开", "等待导入成功", "在世界中启用包"][i])}
        </button>
      ))}
      <small>{message}</small>
    </div>
  );
}
