package com.shieldher.controller;

import com.shieldher.model.SyncModels.SyncBatchRequest;
import com.shieldher.model.SyncModels.SyncBatchResponse;
import com.shieldher.model.SyncModels.SyncedIncidentRecord;
import com.shieldher.service.IncidentSyncService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

@RestController
@RequestMapping("/api")
public class SafetySyncController {

    private static final Pattern DEVICE_ID_PATTERN = Pattern.compile("^[a-zA-Z0-9_-]{8,64}$");
    private static final Pattern EVENT_ID_PATTERN = Pattern.compile("^[a-zA-Z0-9_-]{4,80}$");

    private final IncidentSyncService syncService;

    public SafetySyncController(IncidentSyncService syncService) {
        this.syncService = syncService;
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        return Map.of(
                "status", "ok",
                "service", "shield-her-sync-api",
                "runtime", "java-spring-boot",
                "javaBackendConfigured", true,
                "timestamp", Instant.now().toString()
        );
    }

    @PostMapping("/sync/batch")
    public ResponseEntity<?> syncBatch(
            @RequestHeader(value = "X-Device-Id", required = false) String deviceId,
            @Valid @RequestBody SyncBatchRequest request
    ) {
        if (!isValidDeviceId(deviceId)) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("error", "Valid X-Device-Id header is required."));
        }
        SyncBatchResponse response = syncService.processBatch(deviceId, request.events());
        return ResponseEntity.ok(response);
    }

    @GetMapping("/sync/records")
    public ResponseEntity<?> listRecords(
            @RequestHeader(value = "X-Device-Id", required = false) String deviceId
    ) {
        if (!isValidDeviceId(deviceId)) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("error", "Valid X-Device-Id header is required."));
        }
        List<SyncedIncidentRecord> records = syncService.listForDevice(deviceId);
        return ResponseEntity.ok(Map.of(
                "records", records,
                "count", records.size(),
                "serverTimestamp", Instant.now().toString()
        ));
    }

    @DeleteMapping("/sync/records/{clientEventId}")
    public ResponseEntity<?> deleteRecord(
            @RequestHeader(value = "X-Device-Id", required = false) String deviceId,
            @PathVariable String clientEventId
    ) {
        if (!isValidDeviceId(deviceId)) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("error", "Valid X-Device-Id header is required."));
        }
        if (clientEventId == null || !EVENT_ID_PATTERN.matcher(clientEventId).matches()) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("error", "Invalid event ID."));
        }
        boolean deleted = syncService.deleteRecord(deviceId, clientEventId);
        return ResponseEntity.ok(Map.of("deleted", deleted, "clientEventId", clientEventId));
    }

    @DeleteMapping("/sync/records")
    public ResponseEntity<?> clearRecords(
            @RequestHeader(value = "X-Device-Id", required = false) String deviceId
    ) {
        if (!isValidDeviceId(deviceId)) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("error", "Valid X-Device-Id header is required."));
        }
        syncService.clearDevice(deviceId);
        return ResponseEntity.ok(Map.of("cleared", true, "serverTimestamp", Instant.now().toString()));
    }

    private boolean isValidDeviceId(String deviceId) {
        return deviceId != null && DEVICE_ID_PATTERN.matcher(deviceId).matches();
    }
}
