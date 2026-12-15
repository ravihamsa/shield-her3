package com.shieldher.service;

import com.shieldher.model.SyncModels.RejectedItem;
import com.shieldher.model.SyncModels.SyncBatchResponse;
import com.shieldher.model.SyncModels.SyncEventItem;
import com.shieldher.model.SyncModels.SyncedIncidentRecord;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class IncidentSyncService {

    private static final int MAX_RECORDS_PER_DEVICE = 250;
    private final Map<String, Map<String, SyncedIncidentRecord>> deviceStore = new ConcurrentHashMap<>();

    public SyncBatchResponse processBatch(String deviceId, List<SyncEventItem> events) {
        Map<String, SyncedIncidentRecord> bucket = deviceStore.computeIfAbsent(
                deviceId,
                key -> new LinkedHashMap<>()
        );

        List<String> syncedIds = new ArrayList<>();
        List<RejectedItem> rejectedIds = new ArrayList<>();
        String syncedAt = Instant.now().toString();

        synchronized (bucket) {
            for (SyncEventItem item : events) {
                if ("delete".equals(item.action())) {
                    bucket.remove(item.clientEventId());
                    syncedIds.add(item.clientEventId());
                    continue;
                }

                if (item.type() == null || item.status() == null || item.occurredAt() == null) {
                    rejectedIds.add(new RejectedItem(item.clientEventId(), "Missing required fields for upsert."));
                    continue;
                }

                String normalizedTimestamp;
                try {
                    normalizedTimestamp = Instant.parse(item.occurredAt()).toString();
                } catch (DateTimeParseException ex) {
                    rejectedIds.add(new RejectedItem(item.clientEventId(), "Invalid ISO-8601 occurredAt timestamp."));
                    continue;
                }

                if (bucket.size() >= MAX_RECORDS_PER_DEVICE && !bucket.containsKey(item.clientEventId())) {
                    String oldestKey = bucket.keySet().iterator().next();
                    bucket.remove(oldestKey);
                }

                String safeNote = item.summaryNote() == null ? "" : item.summaryNote().trim();
                if (safeNote.length() > 140) {
                    safeNote = safeNote.substring(0, 140);
                }

                SyncedIncidentRecord record = new SyncedIncidentRecord(
                        item.clientEventId(),
                        deviceId,
                        "upsert",
                        item.type(),
                        item.status(),
                        normalizedTimestamp,
                        Boolean.TRUE.equals(item.hasLocation()),
                        item.contactCountTargeted() == null ? 0 : item.contactCountTargeted(),
                        safeNote,
                        syncedAt
                );
                bucket.put(item.clientEventId(), record);
                syncedIds.add(item.clientEventId());
            }

            return new SyncBatchResponse(syncedIds, rejectedIds, bucket.size(), syncedAt);
        }
    }

    public List<SyncedIncidentRecord> listForDevice(String deviceId) {
        Map<String, SyncedIncidentRecord> bucket = deviceStore.get(deviceId);
        if (bucket == null) {
            return List.of();
        }
        synchronized (bucket) {
            return bucket.values().stream()
                    .sorted(Comparator.comparing(SyncedIncidentRecord::occurredAt).reversed())
                    .toList();
        }
    }

    public boolean deleteRecord(String deviceId, String clientEventId) {
        Map<String, SyncedIncidentRecord> bucket = deviceStore.get(deviceId);
        if (bucket == null) {
            return false;
        }
        synchronized (bucket) {
            return bucket.remove(clientEventId) != null;
        }
    }

    public void clearDevice(String deviceId) {
        deviceStore.remove(deviceId);
    }
}
