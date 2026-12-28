import { Redirect } from "expo-router";
import { Page } from "../kit/page";
import { BagSign, YouSign } from "../kit/tops";
import { paths } from "../paths";
import { useKept } from "../platform/kept-value";

export function TodayScreen() {
  const [welcomed] = useKept("welcomed", false);
  if (!welcomed) return <Redirect href={paths.welcome} />;
  return (
    <Page
      isTab
      leave="none"
      title="Today"
      right={
        <>
          <BagSign />
          <YouSign />
        </>
      }
    />
  );
}
