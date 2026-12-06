import Ionicons from "@expo/vector-icons/Ionicons";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { formatTimestampPl } from "../../../shared/catalog-core";
import { MAX_IMPORT_FILE_BYTES } from "../../../shared/progress-core";
import type { CatalogStats, ProgressExportV1, QuestionProgress } from "../../../shared/types";
import {
  APP_DISPLAY_NAME,
  APP_PACKAGE_ID,
  OFFICIAL_SOURCE_URL,
  PRIVACY_POLICY_URL,
} from "../lib/config";
import { COLORS } from "../theme";

interface ProgressModalProps {
  isOpen: boolean;
  onClose: () => void;
  catalogVersion: string;
  stats: CatalogStats;
  examHistoryCount?: number;
  examPassedCount?: number;
  recentProgress: QuestionProgress | null;
  onBuildExportJson: () => { filename: string; json: string };
  onParseImport: (text: string) => ProgressExportV1;
  onConfirmImport: (payload: ProgressExportV1, mode: "replace" | "merge") => Promise<void>;
  onResetAll: () => Promise<void>;
}

export function ProgressModal({
  isOpen,
  onClose,
  catalogVersion,
  stats,
  examHistoryCount = 0,
  examPassedCount = 0,
  recentProgress,
  onBuildExportJson,
  onParseImport,
  onConfirmImport,
  onResetAll,
}: ProgressModalProps) {
  const [pendingImport, setPendingImport] = useState<ProgressExportV1 | null>(null);
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const accuracy =
    stats.answered > 0 ? Math.round((stats.correct / stats.answered) * 100) : 0;

  const handleExport = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsBusy(true);
    setIsExporting(true);
    try {
      // Yield one frame so the button immediately paints the loading state before JSON.stringify
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

      const { filename, json } = onBuildExportJson();
      const targetFile = new File(Paths.cache, filename);
      targetFile.create({ overwrite: true });

      const [, canShare] = await Promise.all([
        targetFile.write(json),
        Sharing.isAvailableAsync(),
      ]);

      if (!canShare) {
        setErrorMessage("Udostępnianie plików jest niedostępne na tym urządzeniu.");
        return;
      }

      await Sharing.shareAsync(targetFile.uri, {
        mimeType: "application/json",
        dialogTitle: "Eksportuj postęp MotoTeoria (JSON)",
        UTI: "public.json",
      });
      setStatusMessage("Przygotowano plik JSON z kopią zapasową postępu.");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Nie udało się wyeksportować pliku JSON."
      );
    } finally {
      setIsExporting(false);
      setIsBusy(false);
    }
  };

  const handlePickImportFile = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    let tempFile: File | null = null;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/json", "text/plain", "*/*"],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      tempFile = new File(asset.uri);
      const fileSize = typeof asset.size === "number" ? asset.size : tempFile.size;
      if (typeof fileSize === "number" && fileSize > MAX_IMPORT_FILE_BYTES) {
        throw new Error("Wybrany plik jest zbyt duży (maksymalnie 2 MB).");
      }

      const text = await tempFile.text();
      const parsed = onParseImport(text);
      setPendingImport(parsed);
    } catch (err) {
      setPendingImport(null);
      setErrorMessage(err instanceof Error ? err.message : "Błąd odczytu pliku JSON.");
    } finally {
      if (tempFile) {
        try {
          tempFile.delete();
        } catch {
          // Ignore cleanup errors for temporary cache files
        }
      }
    }
  };

  const handleApplyImport = async () => {
    if (!pendingImport) return;
    setErrorMessage(null);
    setIsBusy(true);
    try {
      await onConfirmImport(pendingImport, importMode);
      setStatusMessage(
        `Zaimportowano postęp (${pendingImport.progress.length} wpisów, tryb: ${
          importMode === "merge" ? "scalanie" : "zastąpienie"
        }).`
      );
      setPendingImport(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Nie udało się zapisać importu.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleReset = async () => {
    setIsBusy(true);
    try {
      await onResetAll();
      setConfirmReset(false);
      setPendingImport(null);
      setStatusMessage("Wyczyszczono zapisany postęp.");
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Nie udało się wyczyścić danych.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleOpenLink = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      setErrorMessage(`Nie udało się otworzyć adresu: ${url}`);
    }
  };

  return (
    <Modal
      visible={isOpen}
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Postęp, kopia i informacje</Text>
          <Pressable
            onPress={onClose}
            style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
            accessibilityLabel="Zamknij"
          >
            <Ionicons name="close" size={22} color={COLORS.textSecondary} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.statsGrid}>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Rozwiązane</Text>
              <Text style={styles.statValue}>
                {stats.answered} / {stats.total}
              </Text>
              <Text style={styles.statHint}>Skuteczność: {accuracy}%</Text>
            </View>

            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Powtórka / Wyjaśnienie</Text>
              <Text style={styles.statValue}>
                <Text style={styles.roseNum}>{stats.reviewCount}</Text>
                {" / "}
                <Text style={styles.amberNum}>{stats.explanationCount}</Text>
              </Text>
              <Text style={styles.statHint}>
                Podst. {stats.basicAnswered}/{stats.basicTotal} · Spec.{" "}
                {stats.specialistAnswered}/{stats.specialistTotal}
              </Text>
            </View>
          </View>

          {examHistoryCount > 0 ? (
            <View style={styles.storageBox}>
              <View style={styles.storageRow}>
                <Ionicons name="school-outline" size={16} color={COLORS.amberLight} />
                <Text style={styles.storageText}>
                  Ukończone egzaminy: {examHistoryCount} (zdane: {examPassedCount})
                </Text>
              </View>
            </View>
          ) : null}

          <View style={styles.storageBox}>
            <View style={styles.storageRow}>
              <Ionicons name="hardware-chip-outline" size={16} color={COLORS.emeraldLight} />
              <Text style={styles.storageText}>Pamięć lokalna SQLite (offline)</Text>
            </View>
            {recentProgress?.answeredAt ? (
              <Text style={styles.storageSub}>
                Ostatnia odp.: #{recentProgress.questionId} ·{" "}
                {formatTimestampPl(recentProgress.answeredAt)}
              </Text>
            ) : null}
          </View>

          <View style={styles.sectionCard}>
            <Text style={styles.sectionHeading}>
              KOPIA ZAPASOWA (KOMPATYBILNA Z WERSJĄ WEBOWĄ)
            </Text>

            <View style={styles.btnCol}>
              <Pressable
                disabled={isBusy}
                onPress={handleExport}
                style={({ pressed }) => [
                  styles.exportBtn,
                  isBusy && styles.disabled,
                  pressed && styles.pressed,
                ]}
              >
                {isExporting ? (
                  <>
                    <ActivityIndicator size="small" color={COLORS.bg} />
                    <Text style={styles.exportBtnText}>Przygotowywanie pliku…</Text>
                  </>
                ) : (
                  <>
                    <Ionicons name="download-outline" size={18} color={COLORS.bg} />
                    <Text style={styles.exportBtnText}>Eksportuj postęp (JSON)</Text>
                  </>
                )}
              </Pressable>

              <Pressable
                disabled={isBusy}
                onPress={handlePickImportFile}
                style={({ pressed }) => [
                  styles.importBtn,
                  isBusy && styles.disabled,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons name="cloud-upload-outline" size={18} color={COLORS.text} />
                <Text style={styles.importBtnText}>Importuj z pliku JSON</Text>
              </Pressable>
            </View>

            {pendingImport ? (
              <View style={styles.pendingBox}>
                <Text style={styles.pendingTitle}>
                  Gotowy plik: {pendingImport.progress.length} pytań
                  {pendingImport.examHistory?.length
                    ? `, ${pendingImport.examHistory.length} egzaminów`
                    : ""}{" "}
                  (eksport: {formatTimestampPl(pendingImport.exportedAt)}).
                </Text>

                <View style={styles.modeRow}>
                  <Pressable
                    onPress={() => setImportMode("merge")}
                    style={[
                      styles.modeOption,
                      importMode === "merge" && styles.modeOptionActive,
                    ]}
                  >
                    <Ionicons
                      name={importMode === "merge" ? "radio-button-on" : "radio-button-off"}
                      size={16}
                      color={importMode === "merge" ? COLORS.amberLight : COLORS.textMuted}
                    />
                    <Text style={styles.modeText}>Scal z obecnym</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => setImportMode("replace")}
                    style={[
                      styles.modeOption,
                      importMode === "replace" && styles.modeOptionActive,
                    ]}
                  >
                    <Ionicons
                      name={importMode === "replace" ? "radio-button-on" : "radio-button-off"}
                      size={16}
                      color={importMode === "replace" ? COLORS.amberLight : COLORS.textMuted}
                    />
                    <Text style={styles.modeText}>Zastąp wszystko</Text>
                  </Pressable>
                </View>

                <View style={styles.pendingActions}>
                  <Pressable
                    disabled={isBusy}
                    onPress={handleApplyImport}
                    style={({ pressed }) => [styles.confirmBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.confirmBtnText}>Potwierdź import</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setPendingImport(null)}
                    style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.cancelBtnText}>Anuluj</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {statusMessage ? (
              <View style={styles.statusBanner}>
                <Text style={styles.statusText}>{statusMessage}</Text>
              </View>
            ) : null}

            {errorMessage ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorText}>{errorMessage}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.sectionCard}>
            <Text style={styles.sectionHeading}>O APLIKACJI I ŹRÓDŁO DANYCH</Text>

            <View style={styles.disclaimerBox}>
              <Text style={styles.disclaimerText}>
                <Text style={styles.disclaimerStrong}>{APP_DISPLAY_NAME}</Text> jest{" "}
                <Text style={styles.disclaimerStrong}>
                  nieoficjalną aplikacją edukacyjną
                </Text>{" "}
                i nie jest powiązana z Ministerstwem Infrastruktury, Wojewódzkimi Ośrodkami
                Ruchu Drogowego (WORD) ani żadnym innym organem państwowym.
              </Text>
            </View>

            <Text style={styles.aboutText}>
              Baza pytań kategorii A (stan katalogu: {catalogVersion}) pochodzi z jawnej
              informacji publicznej udostępnianej przez Ministerstwo Infrastruktury (art. 51
              ust. 2b ustawy o kierujących pojazdami). Aplikacja ma wyłącznie charakter
              pomocniczy i nie gwarantuje zdania egzaminu — wiążąca jest zawsze aktualna treść
              ustawy Prawo o ruchu drogowym.
            </Text>

            <View style={styles.linksCol}>
              <Pressable
                onPress={() => handleOpenLink(OFFICIAL_SOURCE_URL)}
                style={({ pressed }) => [styles.linkBtn, pressed && styles.pressed]}
              >
                <Ionicons name="open-outline" size={16} color={COLORS.amberLight} />
                <Text style={styles.linkBtnText}>
                  Oficjalna baza pytań (gov.pl)
                </Text>
              </Pressable>

              <Pressable
                onPress={() => handleOpenLink(PRIVACY_POLICY_URL)}
                style={({ pressed }) => [styles.linkBtn, pressed && styles.pressed]}
              >
                <Ionicons name="shield-checkmark-outline" size={16} color={COLORS.amberLight} />
                <Text style={styles.linkBtnText}>Polityka prywatności</Text>
              </Pressable>
            </View>

            <Text style={styles.packageFootnote}>
              {APP_DISPLAY_NAME} · By Softica · Katalog {catalogVersion} ({APP_PACKAGE_ID})
            </Text>
          </View>

          <View style={styles.resetZone}>
            {!confirmReset ? (
              <Pressable
                onPress={() => setConfirmReset(true)}
                style={({ pressed }) => [styles.resetLinkBtn, pressed && styles.pressed]}
              >
                <Ionicons name="trash-outline" size={15} color={COLORS.roseLight} />
                <Text style={styles.resetLinkText}>
                  Wyczyść cały postęp na tym urządzeniu
                </Text>
              </Pressable>
            ) : (
              <View style={styles.resetConfirmBox}>
                <Text style={styles.resetConfirmText}>
                  Usunąć cały postęp z bazy SQLite?
                </Text>
                <View style={styles.resetActions}>
                  <Pressable
                    disabled={isBusy}
                    onPress={handleReset}
                    style={({ pressed }) => [styles.deleteBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.deleteBtnText}>Usuń</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setConfirmReset(false)}
                    style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.cancelBtnText}>Anuluj</Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: "700",
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    padding: 14,
    gap: 14,
    paddingBottom: 32,
  },
  statsGrid: {
    flexDirection: "row",
    gap: 10,
  },
  statCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    padding: 12,
    gap: 4,
  },
  statLabel: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
  statValue: {
    color: COLORS.text,
    fontSize: 19,
    fontWeight: "800",
  },
  statHint: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  roseNum: {
    color: COLORS.roseLight,
  },
  amberNum: {
    color: COLORS.amberLight,
  },
  storageBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  storageRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  storageText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: "600",
  },
  storageSub: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
  sectionCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    padding: 14,
    gap: 12,
  },
  sectionHeading: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.6,
  },
  btnCol: {
    gap: 8,
  },
  exportBtn: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: COLORS.amber,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  exportBtnText: {
    color: COLORS.bg,
    fontSize: 14,
    fontWeight: "700",
  },
  importBtn: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: COLORS.elevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  importBtnText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "600",
  },
  pendingBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    backgroundColor: COLORS.amberSoft,
    padding: 12,
    gap: 10,
  },
  pendingTitle: {
    color: "#fef3c7",
    fontSize: 12,
    fontWeight: "600",
  },
  modeRow: {
    flexDirection: "row",
    gap: 8,
  },
  modeOption: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  modeOptionActive: {
    borderColor: COLORS.amber,
  },
  modeText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "600",
  },
  pendingActions: {
    flexDirection: "row",
    gap: 8,
  },
  confirmBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    backgroundColor: COLORS.amber,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmBtnText: {
    color: COLORS.bg,
    fontSize: 13,
    fontWeight: "700",
  },
  cancelBtn: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: COLORS.elevated,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelBtnText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: "600",
  },
  statusBanner: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.emeraldBorder,
    backgroundColor: COLORS.emeraldSoft,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  statusText: {
    color: COLORS.emeraldText,
    fontSize: 12,
  },
  errorBanner: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.roseBorder,
    backgroundColor: COLORS.roseSoft,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  errorText: {
    color: COLORS.roseText,
    fontSize: 12,
  },
  disclaimerBox: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    backgroundColor: COLORS.amberSoft,
    padding: 12,
  },
  disclaimerText: {
    color: "#fde68a",
    fontSize: 12,
    lineHeight: 18,
  },
  disclaimerStrong: {
    color: "#fef3c7",
    fontWeight: "700",
  },
  aboutText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  linksCol: {
    gap: 8,
  },
  linkBtn: {
    minHeight: 42,
    borderRadius: 10,
    backgroundColor: COLORS.elevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  linkBtnText: {
    color: COLORS.amberLight,
    fontSize: 13,
    fontWeight: "600",
  },
  packageFootnote: {
    color: COLORS.textDim,
    fontSize: 11,
  },
  resetZone: {
    paddingTop: 4,
  },
  resetLinkBtn: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 4,
  },
  resetLinkText: {
    color: COLORS.roseLight,
    fontSize: 13,
    fontWeight: "600",
  },
  resetConfirmBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.roseBorder,
    backgroundColor: COLORS.roseSoft,
    padding: 12,
    gap: 10,
  },
  resetConfirmText: {
    color: COLORS.roseText,
    fontSize: 13,
    fontWeight: "600",
  },
  resetActions: {
    flexDirection: "row",
    gap: 8,
  },
  deleteBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    backgroundColor: COLORS.rose,
    alignItems: "center",
    justifyContent: "center",
  },
  deleteBtnText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
  },
  disabled: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.78,
  },
});
