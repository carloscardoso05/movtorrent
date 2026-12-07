#!/usr/bin/env bash
#
# Benchmarks the centralized (net/TCP) and p2p (libp2p DHT) prototypes at
# increasing concurrent-client counts and tabulates the [metrics] lines each
# client prints (bytes, dial latency, transfer duration, throughput).
#
# Usage: scripts/bench.sh [concurrency-level ...]
#   scripts/bench.sh            # defaults to 1 2 4
#   scripts/bench.sh 1 2 4 8

set -u
cd "$(dirname "$0")/.."

LEVELS=("$@")
if [ ${#LEVELS[@]} -eq 0 ]; then
	LEVELS=(1 2 4)
fi

BIN_DIR="$(mktemp -d)"
WORK_DIR="$(mktemp -d)"
RESULTS_DIR="results"
mkdir -p "$RESULTS_DIR"

CENTRALIZED_CSV="$RESULTS_DIR/centralized.csv"
P2P_CSV="$RESULTS_DIR/p2p.csv"

PIDS_TO_KILL=()

cleanup() {
	for pid in "${PIDS_TO_KILL[@]}"; do
		kill "$pid" >/dev/null 2>&1
	done
	rm -rf "$WORK_DIR" "$BIN_DIR"
}
trap cleanup EXIT INT TERM

echo "Building binaries..."
go build -o "$BIN_DIR/centralized" ./centralized || exit 1
go build -o "$BIN_DIR/p2p" . || exit 1

# extracts a numeric field (key=value) from a metrics line
field() {
	local line="$1" key="$2"
	echo "$line" | grep -oP "(?<=${key}=)[0-9.]+"
}

echo "arch,concurrency,run,bytes,dial_latency_ms,transfer_duration_ms,total_duration_ms,throughput_MBs" >"$CENTRALIZED_CSV"
echo "arch,concurrency,run,bytes,dial_latency_ms,transfer_duration_ms,total_duration_ms,throughput_MBs" >"$P2P_CSV"

bench_centralized() {
	echo "== centralized =="

	"$BIN_DIR/centralized" -listen 127.0.0.1:19191 >"$WORK_DIR/centralized-server.log" 2>&1 &
	local server_pid=$!
	PIDS_TO_KILL+=("$server_pid")

	for _ in $(seq 1 50); do
		grep -q "listening on" "$WORK_DIR/centralized-server.log" 2>/dev/null && break
		sleep 0.1
	done

	for c in "${LEVELS[@]}"; do
		echo "  concurrency=$c"
		local client_pids=()
		for i in $(seq 1 "$c"); do
			"$BIN_DIR/centralized" -connect 127.0.0.1:19191 \
				-out "$WORK_DIR/centralized_${c}_${i}.mp4" \
				>"$WORK_DIR/centralized_${c}_${i}.log" 2>&1 &
			client_pids+=($!)
		done
		for pid in "${client_pids[@]}"; do
			wait "$pid"
		done

		for i in $(seq 1 "$c"); do
			local log="$WORK_DIR/centralized_${c}_${i}.log"
			local line
			line=$(grep "\[metrics\]" "$log")
			if [ -z "$line" ]; then
				echo "    run $i: no metrics line (check $log)" >&2
				continue
			fi
			echo "centralized,$c,$i,$(field "$line" bytes),$(field "$line" dial_latency_ms),$(field "$line" transfer_duration_ms),$(field "$line" total_duration_ms),$(field "$line" throughput_MBs)" >>"$CENTRALIZED_CSV"
			rm -f "$WORK_DIR/centralized_${c}_${i}.mp4"
		done
	done

	kill "$server_pid" >/dev/null 2>&1
}

bench_p2p() {
	echo "== p2p =="

	"$BIN_DIR/p2p" >"$WORK_DIR/bootstrap.log" 2>&1 &
	local boot_pid=$!
	PIDS_TO_KILL+=("$boot_pid")

	local boot_addr="" cid=""
	for _ in $(seq 1 100); do
		boot_addr=$(grep -oP '(?<=Bootpeer Address: )\S+' "$WORK_DIR/bootstrap.log" 2>/dev/null)
		cid=$(grep -oP '(?<=Boot Provides:  )\S+' "$WORK_DIR/bootstrap.log" 2>/dev/null)
		[ -n "$boot_addr" ] && [ -n "$cid" ] && break
		sleep 0.1
	done

	if [ -z "$boot_addr" ] || [ -z "$cid" ]; then
		echo "  bootstrap peer never came up, check $WORK_DIR/bootstrap.log" >&2
		return 1
	fi
	echo "  bootstrap=$boot_addr cid=$cid"

	for c in "${LEVELS[@]}"; do
		echo "  concurrency=$c"
		local client_pids=()
		for i in $(seq 1 "$c"); do
			"$BIN_DIR/p2p" "$boot_addr" "$cid" "$WORK_DIR/p2p_${c}_${i}.mp4" \
				>"$WORK_DIR/p2p_${c}_${i}.log" 2>&1 &
			client_pids+=($!)
		done

		# wait for each client to print its metrics line, then signal it to
		# exit cleanly (the client otherwise blocks waiting for SIGINT/SIGTERM)
		for idx in "${!client_pids[@]}"; do
			local i=$((idx + 1))
			local pid="${client_pids[$idx]}"
			local log="$WORK_DIR/p2p_${c}_${i}.log"
			for _ in $(seq 1 200); do
				grep -q "\[metrics\]" "$log" 2>/dev/null && break
				sleep 0.1
			done
			kill "$pid" >/dev/null 2>&1
		done
		for pid in "${client_pids[@]}"; do
			wait "$pid" 2>/dev/null
		done

		for i in $(seq 1 "$c"); do
			local log="$WORK_DIR/p2p_${c}_${i}.log"
			local line
			line=$(grep "\[metrics\]" "$log")
			if [ -z "$line" ]; then
				echo "    run $i: no metrics line (check $log)" >&2
				continue
			fi
			echo "p2p,$c,$i,$(field "$line" bytes),$(field "$line" dial_latency_ms),$(field "$line" transfer_duration_ms),$(field "$line" total_duration_ms),$(field "$line" throughput_MBs)" >>"$P2P_CSV"
			rm -f "$WORK_DIR/p2p_${c}_${i}.mp4"
		done
	done

	kill "$boot_pid" >/dev/null 2>&1
}

bench_centralized
bench_p2p

echo
echo "== summary (mean throughput_MBs / mean total_duration_ms per concurrency) =="
for csv in "$CENTRALIZED_CSV" "$P2P_CSV"; do
	awk -F, 'NR>1 {
		key=$1","$2
		sum_t[key]+=$8; sum_d[key]+=$7; n[key]++
	}
	END {
		for (k in n) printf "%-24s runs=%-3d mean_throughput_MBs=%-8.2f mean_total_duration_ms=%-10.2f\n", k, n[k], sum_t[k]/n[k], sum_d[k]/n[k]
	}' "$csv" | sort
done

echo
echo "Raw data: $CENTRALIZED_CSV , $P2P_CSV"
