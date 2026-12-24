import { Button } from "../components/Button";
import { ErrorMessage } from "../components/ErrorMessage";
import styles from "./WalletTopup.module.css";
import { formatPrice, sleep } from "../utils/helpers";
import { useGetWalletBalance } from "../hooks/useGetWalletBalance";
import { useEffect, useState } from "react";
import { apiFetch } from "../services/api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiLink } from "../types/common";
import { APP_ROUTES } from "../routes";
import { DismissButton } from "../components/layouts/LayoutControls";
import { QUERY_KEYS } from "../constants/queryKeys";

export function WalletTopup() {
  // On component mount, check if we were redirected from the payment provider checkout
  const paymentRef = getPaymentReferenceFromUrl();

  const [paymentStatusMessage, setPaymentStatusMessage] = useState<
    string | null
  >(null);

  const queryClient = useQueryClient();

  useEffect(() => {
    if (!paymentRef) {
      return;
    }

    let cancelled = false;

    (async () => {
      setPaymentStatusMessage("We are confirming your payment...");

      const paymentVerificationEndpoint = `/wallets/topup/verify?reference=${paymentRef}`;

      try {
        let response = await apiFetch<WalletTopupVerificationResponse>(
          paymentVerificationEndpoint,
          { method: "GET", requiresAuth: true },
        );

        let attempts = 0;

        while (attempts < 3 && response.data.status === "pending") {
          attempts += 1;

          await sleep(3000);

          if (cancelled) {
            return;
          }

          response = await apiFetch<WalletTopupVerificationResponse>(
            paymentVerificationEndpoint,
            { method: "GET", requiresAuth: true },
          );
        }

        if (cancelled) {
          return;
        }

        switch (response.data.status) {
          case "completed":
            setPaymentStatusMessage(
              `Your payment of ${formatPrice(response.data.amount)} was successful.`,
            );

            queryClient.invalidateQueries({
              queryKey: [QUERY_KEYS.WALLET_BALANCE],
            });

            break;

          case "pending":
            setPaymentStatusMessage(
              "Your payment is currently being processed. Your balance will update automatically once confirmed.",
            );
            break;

          default: // "failed"
            setPaymentStatusMessage(
              "Payment verification failed. Please contact support if you were charged.",
            );
            break;
        }

        clearPaymentReferenceFromUrl();
      } catch {
        if (cancelled) {
          return;
        }

        clearPaymentReferenceFromUrl();

        setPaymentStatusMessage(
          "Payment verification failed. Please contact support if you were charged.",
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [paymentRef, queryClient]);

  const { walletBalanceDetails, viewBalanceError, isPending } =
    useGetWalletBalance();

  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState<string>("");

  const mutation = useMutation({
    mutationFn: (initializeTopupLink: ApiLink) => {
      return apiFetch<WalletTopupInitializationResponse>(
        initializeTopupLink.href,
        {
          method: initializeTopupLink.method,
          body: JSON.stringify({
            amount: amount.trim() === "" ? null : Number(amount),
            callback_url: `${window.location.origin}${APP_ROUTES.FARMER_DASHBOARD.WALLET}`,
          }),
          requiresAuth: true,
        },
      );
    },
    onSuccess: (response) => {
      // Redirect to the authorization url returned in the response
      window.location.href = response.data.authorization_url;
    },
  });

  const handleTopupInitialize = () => {
    const initializeTopupLink = walletBalanceDetails?.links.initialize_topup;

    if (!initializeTopupLink) {
      setError(
        "Wallet topup initialization endpoint not provided by server. Please try again later.",
      );
      return;
    }

    const trimmedAmount = amount.trim();
    const numericAmount = Number(trimmedAmount);

    if (!trimmedAmount || Number.isNaN(numericAmount) || numericAmount <= 0) {
      setError("Please enter a valid amount greater than 0.");
      return;
    }

    setError(null);

    mutation.mutate(initializeTopupLink);
  };

  return (
    <section className={styles.container} aria-label="Wallet top up">
      <header className={styles.header}>
        <h2 className={styles.title}>Top Up Wallet</h2>
        <p className={styles.subtitle}>Add funds to your balance</p>
      </header>

      {paymentStatusMessage && (
        <div className={styles.paymentStatusBanner}>
          <span>{paymentStatusMessage}</span>
          <DismissButton
            className={styles.paymentStatusBannerCloseBtn}
            onDismiss={() => setPaymentStatusMessage(null)}
          />
        </div>
      )}

      <div className={styles.balanceCard}>
        {viewBalanceError && (
          <ErrorMessage errorMessage={viewBalanceError.message} />
        )}

        <div className={styles.balanceRow}>
          <span className={styles.balanceLabel}>Available balance</span>
          <strong className={styles.balanceAmount}>
            {isPending
              ? "..."
              : walletBalanceDetails
                ? formatPrice(walletBalanceDetails.available_balance)
                : "N/A"}
          </strong>
        </div>
        <hr className={styles.divider} />
        <div className={styles.balanceRow}>
          <span className={styles.balanceLabelMuted}>Locked balance</span>
          <span className={styles.balanceAmountMuted}>
            {isPending
              ? "..."
              : walletBalanceDetails
                ? formatPrice(walletBalanceDetails.locked_balance)
                : "N/A"}
          </span>
        </div>
      </div>

      <div className={styles.amountSection}>
        <label htmlFor="topup-amount" className={styles.label}>
          Amount
        </label>
        <input
          id="topup-amount"
          type="number"
          step="50"
          min="50"
          className={styles.amountInput}
          placeholder="Enter amount"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          disabled={mutation.isPending}
        />

        <div className={styles.presets} role="group" aria-label="Quick amounts">
          <Button
            type="button"
            className={styles.presetBtn}
            onClick={() => setAmount("1000")}
            disabled={mutation.isPending}
          >
            ₦1,000
          </Button>
          <Button
            type="button"
            className={styles.presetBtn}
            onClick={() => setAmount("2500")}
            disabled={mutation.isPending}
          >
            ₦2,500
          </Button>
          <Button
            type="button"
            className={styles.presetBtn}
            onClick={() => setAmount("5000")}
            disabled={mutation.isPending}
          >
            ₦5,000
          </Button>
          <Button
            type="button"
            className={styles.presetBtn}
            onClick={() => setAmount("10000")}
            disabled={mutation.isPending}
          >
            ₦10,000
          </Button>
        </div>
      </div>

      {(error || mutation.error) && (
        <ErrorMessage
          errorMessage={
            error ?? mutation.error?.message ?? "Something went wrong."
          }
        />
      )}

      <div className={styles.actions}>
        <Button
          type="button"
          onClick={handleTopupInitialize}
          loading={mutation.isPending}
          loadingText="Initializing payment..."
          disabled={mutation.isPending}
        >
          Continue to Payment
        </Button>
      </div>
    </section>
  );
}

type WalletTopupInitializationResponse = {
  message: string;
  data: {
    access_code: string;
    authorization_url: string;
    reference: string;
  };
};

type WalletTopupVerificationResponse = {
  message: string;
  data: {
    status: "pending" | "completed" | "failed";
    amount: number;
  };
};

function getPaymentReferenceFromUrl() {
  const params = new URLSearchParams(window.location.search);

  return params.get("reference") || params.get("trxref");
}

function clearPaymentReferenceFromUrl() {
  const url = new URL(window.location.href);
  url.searchParams.delete("reference");
  url.searchParams.delete("trxref");

  console.log(url);

  window.history.replaceState(
    {},
    "",
    `${url.pathname}${url.search}${url.hash}`,
  );
}
