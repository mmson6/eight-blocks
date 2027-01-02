import { useLocalSearchParams } from "expo-router";
import { AtWork, PageRoute } from "../../src/kit/route";
import { QrPage } from "../../src/settings/qr";

/** The QR code takes the whole screen, on a tablet as well: somebody holds a phone in front of it. */
export default function ShopSubRoute() {
  const { page } = useLocalSearchParams<{ page: string }>();
  if (page !== "qr") return <PageRoute is="/shop/[page]" />;
  return (
    <AtWork>
      <QrPage />
    </AtWork>
  );
}
