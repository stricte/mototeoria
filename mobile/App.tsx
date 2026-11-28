import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { computeCatalogStats } from "../shared/catalog-core";
import { buildSearchIndex } from "../shared/search";
import type { QuestionProgress } from "../shared/types";
import { loadBundledCatalog, loadBundledSearchMeta } from "./src/lib/catalog";
import { APP_DISPLAY_NAME, APP_PACKAGE_ID, getMediaBaseUrl } from "./src/lib/config";
import { mobileDb } from "./src/lib/sqlite-db";

export default function App() {
  const catalog = useMemo(() => loadBundledCatalog(), []);
  const searchMeta = useMemo(() => loadBundledSearchMeta(), []);
  const searchIndex = useMemo(
    () => buildSearchIndex(catalog.questions, searchMeta),
    [catalog.questions, searchMeta]
  );

  const [progressMap, setProgressMap] = useState<Map<string, QuestionProgress>>(new Map());
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    mobileDb
      .getAllProgress()
      .then((loaded) => {
        if (!active) return;
        setProgressMap(loaded);
        setDbReady(true);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setDbError(err instanceof Error ? err.message : "Błąd inicjalizacji SQLite");
      });

    return () => {
      active = false;
    };
  }, []);

  const stats = useMemo(
    () => computeCatalogStats(catalog.questions, progressMap),
    [catalog.questions, progressMap]
  );

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <View style={styles.card}>
          <Text style={styles.badge}>KAT. A · {catalog.version}</Text>
          <Text style={styles.title}>{APP_DISPLAY_NAME}</Text>
          <Text style={styles.subtitle}>{APP_PACKAGE_ID}</Text>

          <View style={styles.row}>
            <Text style={styles.label}>Pytania w bazie:</Text>
            <Text style={styles.value}>{stats.total}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Indeks wyszukiwania:</Text>
            <Text style={styles.value}>{searchIndex.metaCount}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>SQLite (zapisane odpowiedzi):</Text>
            <Text style={styles.value}>
              {dbError ? `Błąd: ${dbError}` : dbReady ? `${stats.answered}` : "Ładowanie..."}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Serwer mediów:</Text>
            <Text style={styles.valueSmall}>{getMediaBaseUrl()}</Text>
          </View>
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#020617",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: "#0f172a",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#1e293b",
    padding: 20,
    gap: 10,
  },
  badge: {
    alignSelf: "flex-start",
    color: "#fbbf24",
    backgroundColor: "rgba(245, 158, 11, 0.14)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    fontSize: 12,
    fontWeight: "700",
  },
  title: {
    color: "#f8fafc",
    fontSize: 24,
    fontWeight: "700",
  },
  subtitle: {
    color: "#94a3b8",
    fontSize: 13,
    marginBottom: 8,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: "#1e293b",
  },
  label: {
    color: "#cbd5e1",
    fontSize: 14,
  },
  value: {
    color: "#f8fafc",
    fontSize: 14,
    fontWeight: "600",
  },
  valueSmall: {
    color: "#fbbf24",
    fontSize: 12,
    fontWeight: "500",
  },
});
