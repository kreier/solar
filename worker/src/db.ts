import { Env, StationRecord, TelemetryPayload, MeasurementRecord } from "./types";

export class Database {
  private db: D1Database;

  constructor(env: Env) {
    this.db = env.DB;
  }

  async upsertStation(
    stationId: string,
    location: string,
    description: string,
    deviceToken: string,
    firmwareVersion?: string,
    isCanary?: number
  ): Promise<void> {
    const now = new Date().toISOString();
    await this.db
      .prepare(
        `INSERT INTO stations (
           station_id, location, description, device_token, firmware_version, is_canary, created_at, last_seen
         ) VALUES (
           ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7
         )
         ON CONFLICT(station_id) DO UPDATE SET
           location = excluded.location,
           description = excluded.description,
           device_token = excluded.device_token,
           firmware_version = COALESCE(excluded.firmware_version, stations.firmware_version),
           is_canary = COALESCE(excluded.is_canary, stations.is_canary),
           last_seen = excluded.last_seen`
      )
      .bind(
        stationId,
        location,
        description,
        deviceToken,
        firmwareVersion || null,
        isCanary !== undefined ? isCanary : 0,
        now
      )
      .run();
  }

  async getStation(stationId: string): Promise<StationRecord | null> {
    return await this.db
      .prepare(`SELECT * FROM stations WHERE station_id = ?1 COLLATE NOCASE LIMIT 1`)
      .bind(stationId)
      .first<StationRecord>();
  }

  async getStationByToken(token: string): Promise<StationRecord | null> {
    return await this.db
      .prepare(`SELECT * FROM stations WHERE device_token = ?1 LIMIT 1`)
      .bind(token)
      .first<StationRecord>();
  }

  async listStations(): Promise<StationRecord[]> {
    const result = await this.db
      .prepare(`SELECT * FROM stations ORDER BY last_seen DESC`)
      .all<StationRecord>();
    return result.results || [];
  }

  async insertMeasurement(
    payload: TelemetryPayload,
    clientIp: string | null
  ): Promise<void> {
    const now = new Date().toISOString();
    const nowMs = Date.now();

    // 1. If batch_samples are present (Minimal Energy or outage buffer), insert buffered samples first
    if (payload.batch_samples && payload.batch_samples.length > 0) {
      const count = payload.batch_samples.length;
      const batchStmts: D1PreparedStatement[] = [];
      let lastLipoMv = payload.lipo_mv;
      let lastTempC = payload.temp_c;
      for (let i = 0; i < count; i++) {
        const sample = payload.batch_samples[i];
        // Use explicit epoch_s (NVS-persisted samples) if valid, else uptime_s delta, else 10-minute spacing
        const hasEpoch = sample.epoch_s != null && sample.epoch_s > 1700000000;
        const hasUptimeDelta =
          sample.uptime_s != null &&
          payload.uptime_s != null &&
          payload.uptime_s >= sample.uptime_s;
        const sampleTimeMs = hasEpoch
          ? sample.epoch_s! * 1000
          : hasUptimeDelta
            ? nowMs - (payload.uptime_s! - sample.uptime_s!) * 1000
            : nowMs - (count - i) * 10 * 60 * 1000;
        const sampleTime = new Date(sampleTimeMs).toISOString();

        if (!sample.solar_only && sample.lipo_mv != null) {
          lastLipoMv = sample.lipo_mv;
        }
        if (!sample.solar_only && sample.temp_c != null) {
          lastTempC = sample.temp_c;
        }

        const sSolarV = sample.solar_mv / 1000.0;
        const sLipoMv = sample.lipo_mv ?? lastLipoMv;
        const sLipoV = sLipoMv / 1000.0;
        const sTempC = sample.temp_c ?? lastTempC;
        const sTempMv = Math.round(sTempC * 10.0);

        batchStmts.push(
          this.db
            .prepare(
              `INSERT INTO measurements (
                 station_id, timestamp, solar_mv, solar_v, lipo_mv, lipo_v,
                 temp_c, temp_mv, raw_pin32, raw_pin34, raw_pin35, boot_count,
                 cycle_boot_ms, cycle_measure_ms, cycle_wifi_ms, cycle_ip_ms,
                 cycle_upload_ms, cycle_total_ms, cycle_http_code, raw_payload, uptime_s
               ) VALUES (
                 ?1, ?2, ?3, ?4, ?5, ?6,
                 ?7, ?8, NULL, NULL, NULL, ?9,
                 NULL, NULL, NULL, NULL,
                 NULL, NULL, 200, ?10, ?11
               )`
            )
            .bind(
              payload.station_id,
              sampleTime,
              sample.solar_mv,
              sSolarV,
              sLipoMv,
              sLipoV,
              sTempC,
              sTempMv,
              sample.boot_count ?? null,
              JSON.stringify(sample),
              sample.uptime_s ?? null
            )
        );
      }
      await this.db.batch(batchStmts);
    }

    if (payload.batch_only) {
      return;
    }

    // 2. Insert current latest cycle measurement
    const solarV = payload.solar_v ?? payload.solar_mv / 1000.0;
    const lipoV = payload.lipo_v ?? payload.lipo_mv / 1000.0;
    const tempMv = payload.temp_mv ?? Math.round(payload.temp_c * 10.0);

    const prev = payload.prev_cycle;
    const cur = payload.current_cycle;

    const bootMs = prev?.boot_ms ?? null;
    const measureMs = prev?.measure_ms ?? cur?.measure_ms ?? null;
    const wifiMs = prev?.wifi_connect_ms ?? cur?.wifi_connect_ms ?? null;
    const ipMs = prev?.ip_obtain_ms ?? cur?.ip_obtain_ms ?? null;
    const dnsMs = prev?.dns_ms ?? cur?.dns_ms ?? null;
    const tcpMs = prev?.tcp_ms ?? cur?.tcp_ms ?? null;
    const tlsMs = prev?.tls_ms ?? cur?.tls_ms ?? null;
    const postMs = prev?.post_ms ?? cur?.post_ms ?? null;
    const serverMs = prev?.server_ms ?? cur?.server_ms ?? null;
    const uploadMs = prev?.upload_ms ?? null;
    const totalMs = prev?.total_cycle_ms ?? (uploadMs && wifiMs && measureMs ? (measureMs + wifiMs + (ipMs || 0) + uploadMs) : null);
    const httpCode = prev?.http_code ?? 200;

    await this.db
      .prepare(
        `INSERT INTO measurements (
           station_id, timestamp, solar_mv, solar_v, lipo_mv, lipo_v,
           temp_c, temp_mv, raw_pin32, raw_pin34, raw_pin35, boot_count,
           cycle_boot_ms, cycle_measure_ms, cycle_wifi_ms, cycle_ip_ms,
           cycle_dns_ms, cycle_tcp_ms, cycle_tls_ms, cycle_post_ms, cycle_server_ms,
           cycle_upload_ms, cycle_total_ms, cycle_http_code,
           wifi_max_packets, wifi_busiest_channel, ble_unique_devices, wifi_channels_json,
           raw_payload, uptime_s
         ) VALUES (
           ?1, ?2, ?3, ?4, ?5, ?6,
           ?7, ?8, ?9, ?10, ?11, ?12,
           ?13, ?14, ?15, ?16,
           ?17, ?18, ?19, ?20, ?21,
           ?22, ?23, ?24,
           ?25, ?26, ?27, ?28,
           ?29, ?30
         )`
      )
      .bind(
        payload.station_id,
        now,
        payload.solar_mv,
        solarV,
        payload.lipo_mv,
        lipoV,
        payload.temp_c,
        tempMv,
        payload.raw_adc?.pin32 ?? null,
        payload.raw_adc?.pin34 ?? null,
        payload.raw_adc?.pin35 ?? null,
        payload.boot_count ?? null,
        bootMs,
        measureMs,
        wifiMs,
        ipMs,
        dnsMs,
        tcpMs,
        tlsMs,
        postMs,
        serverMs,
        uploadMs,
        totalMs,
        httpCode,
        payload.monitor?.wifi_max_packets ?? 0,
        payload.monitor?.wifi_busiest_channel ?? 0,
        payload.monitor?.ble_unique_devices ?? 0,
        payload.monitor?.wifi_channels ? JSON.stringify(payload.monitor.wifi_channels) : null,
        JSON.stringify(payload),
        payload.uptime_s ?? null
      )
      .run();

    // 3. Update station last_seen, current readings, canary status, and uptime
    await this.db
      .prepare(
        `UPDATE stations SET
           last_seen = ?1,
           firmware_version = COALESCE(?2, firmware_version),
           location = COALESCE(?3, location),
           battery_mv = ?4,
           solar_mv = ?5,
           temp_c = ?6,
           ip_address = COALESCE(?7, ip_address),
           is_canary = CASE WHEN ?8 IS NOT NULL THEN ?8 ELSE is_canary END,
           uptime_s = CASE WHEN ?9 IS NOT NULL THEN ?9 ELSE uptime_s END
         WHERE LOWER(station_id) = LOWER(?10)`
      )
      .bind(
        now,
        payload.firmware_version ?? null,
        payload.location ?? null,
        payload.lipo_mv,
        payload.solar_mv,
        payload.temp_c,
        clientIp,
        payload.is_canary ?? null,
        payload.uptime_s ?? null,
        payload.station_id
      )
      .run();
  }

  async getHistory(
    stationId: string,
    days: number = 3
  ): Promise<MeasurementRecord[]> {
    const cutoffDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    const result = await this.db
      .prepare(
        `SELECT * FROM measurements
         WHERE station_id = ?1 AND timestamp >= ?2
         ORDER BY timestamp ASC`
      )
      .bind(stationId, cutoffDate)
      .all<MeasurementRecord>();

    const rows = result.results || [];
    return rows.map(r => {
      let pMw = r.power_mw ?? null;
      if (pMw === null && r.raw_payload) {
        try {
          const raw = typeof r.raw_payload === "string" ? JSON.parse(r.raw_payload) : r.raw_payload;
          pMw = raw?.power_mw ?? raw?.ina3221?.ch1_solar?.power_mw ?? null;
        } catch (_) {}
      }
      return {
        ...r,
        power_mw: pMw ?? 0
      };
    });
  }

  async updateStationSettings(
    stationId: string,
    settings: {
      power_mode?: number;
      enable_lipo?: number;
      location?: string;
      is_canary?: number;
      target_version?: string | null;
      static_load_ohm?: number;
    }
  ): Promise<void> {
    await this.db
      .prepare(
        `UPDATE stations SET
           power_mode = CASE WHEN ?2 IS NOT NULL THEN ?2 ELSE power_mode END,
           enable_lipo = CASE WHEN ?3 IS NOT NULL THEN ?3 ELSE enable_lipo END,
           location = CASE WHEN ?4 IS NOT NULL THEN ?4 ELSE location END,
           is_canary = CASE WHEN ?5 IS NOT NULL THEN ?5 ELSE is_canary END,
           target_version = CASE WHEN ?6 IS NOT NULL THEN ?6 ELSE target_version END,
           static_load_ohm = CASE WHEN ?7 IS NOT NULL THEN ?7 ELSE static_load_ohm END
         WHERE LOWER(station_id) = LOWER(?1)`
      )
      .bind(
        stationId,
        settings.power_mode !== undefined ? settings.power_mode : null,
        settings.enable_lipo !== undefined ? settings.enable_lipo : null,
        settings.location !== undefined ? settings.location : null,
        settings.is_canary !== undefined ? settings.is_canary : null,
        settings.target_version !== undefined ? settings.target_version : null,
        settings.static_load_ohm !== undefined ? settings.static_load_ohm : null
      )
      .run();
  }

  async deleteStation(stationId: string): Promise<{ deletedMeasurements: number; deletedStation: boolean }> {
    const mRes = await this.db
      .prepare(`DELETE FROM measurements WHERE station_id = ?1`)
      .bind(stationId)
      .run();
    const sRes = await this.db
      .prepare(`DELETE FROM stations WHERE station_id = ?1`)
      .bind(stationId)
      .run();
    return {
      deletedMeasurements: mRes.meta?.changes ?? 0,
      deletedStation: (sRes.meta?.changes ?? 0) > 0
    };
  }

  async pruneMeasurements(stationId: string, olderThanDays: number): Promise<number> {
    const cutoffDate = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000).toISOString();
    const res = await this.db
      .prepare(`DELETE FROM measurements WHERE station_id = ?1 AND timestamp < ?2`)
      .bind(stationId, cutoffDate)
      .run();
    return res.meta?.changes ?? 0;
  }
}
