package com.shieldher.model;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;

public class SyncModels {

    public record SyncBatchRequest(
            @NotNull(message = "events list is required")
            @Size(max = 50, message = "Maximum batch size is 50 events")
            List<@Valid SyncEventItem> events
    ) {}

    public record SyncEventItem(
            @NotBlank
            @Pattern(regexp = "^[a-zA-Z0-9_-]{4,80}$", message = "Invalid clientEventId format")
            String clientEventId,

            @NotBlank
            @Pattern(regexp = "^(upsert|delete)$", message = "Action must be upsert or delete")
            String action,

            @Pattern(regexp = "^(sos|safety_timer|voice_sos)$", message = "Invalid event type")
            String type,

            @Pattern(
                    regexp = "^(prepared|share_opened|cancelled|location_failed|timer_started|timer_completed|timer_expired|timer_cancelled|escalated)$",
                    message = "Invalid event status"
            )
            String status,

            String occurredAt,

            Boolean hasLocation,

            @Min(0)
            @Max(50)
            Integer contactCountTargeted,

            @Size(max = 140)
            String summaryNote
    ) {}

    public record SyncedIncidentRecord(
            String clientEventId,
            String deviceId,
            String action,
            String type,
            String status,
            String occurredAt,
            boolean hasLocation,
            int contactCountTargeted,
            String summaryNote,
            String syncedAt
    ) {}

    public record RejectedItem(String clientEventId, String reason) {}

    public record SyncBatchResponse(
            List<String> syncedIds,
            List<RejectedItem> rejectedIds,
            int totalStoredForDevice,
            String serverTimestamp
    ) {}
}
