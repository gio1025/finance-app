import type { Href } from "expo-router";
import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { useAuth } from "../lib/auth/AuthContext";
import { getFirstNavigationItem, getNavigationHref } from "../lib/navigationPreferences";

export default function IndexRoute() {
  const { status } = useAuth();
  const [target, setTarget] = useState<Href | null>(null);

  useEffect(() => {
    let active = true;
    if (status === "signedIn" || status === "guest") {
      void getFirstNavigationItem().then((item) => {
        if (active) setTarget(getNavigationHref(item));
      });
    }

    return () => {
      active = false;
    };
  }, [status]);

  if (status === "loading") return null;
  if (status === "signedOut") return <Redirect href="/login" />;
  if (!target) return null;
  return <Redirect href={target} />;
}
