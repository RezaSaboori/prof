from django.db import models
from django.utils import timezone
from django.conf import settings
import uuid


class MentorRun(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    profile_id = models.BigIntegerField(null=True)
    max_jobs = models.PositiveIntegerField()
    mode = models.CharField(max_length=10, default='mentor', choices=[('mentor', 'Mentor'), ('search', 'Search'), ('custom', 'Custom')])
    # Keep the existing field name for stored runs and API clients.
    input_url = models.TextField(max_length=20_000, blank=True)
    status = models.CharField(max_length=20, default='starting')
    outcome = models.CharField(max_length=20, blank=True)
    execution_id = models.CharField(max_length=100, blank=True)
    message = models.TextField(blank=True)
    supabase_saved = models.BooleanField(null=True)
    acknowledged = models.BooleanField(default=False)
    created_at = models.DateTimeField(default=timezone.now)
    checked_at = models.DateTimeField(null=True)
    # Presentation acknowledgement never releases an operational or financial lock.
    presentation_reset = models.BooleanField(default=False)
    cancellation_attempt = models.UUIDField(null=True)
    cancellation_error = models.CharField(max_length=40, blank=True)
    cancellation_notice_ack = models.UUIDField(null=True)
    settlement_state = models.CharField(max_length=20, default='legacy')
    unit_price_cents = models.PositiveIntegerField(default=0)
    reserved_cents = models.PositiveBigIntegerField(default=0)
    captured_cents = models.PositiveBigIntegerField(default=0)
    released_cents = models.PositiveBigIntegerField(default=0)
    result_ids = models.JSONField(default=list)
    expires_at = models.DateTimeField(null=True)
    dispatch_attempted_at = models.DateTimeField(null=True)
    lease_until = models.DateTimeField(null=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [models.UniqueConstraint(
            fields=['user'], condition=models.Q(status__in=['starting', 'running', 'unknown', 'settling']),
            name='one_active_mentor_run_per_user',
        ), models.UniqueConstraint(fields=['execution_id'], condition=~models.Q(execution_id=''),
                                   name='one_request_per_execution')]


class WorkflowWorkerState(models.Model):
    name = models.CharField(max_length=32, primary_key=True)
    heartbeat_at = models.DateTimeField(default=timezone.now)


class EventDelivery(models.Model):
    """Local delivery queue for the single Supabase diagnostic events table."""
    event_id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    payload = models.JSONField()
    created_at = models.DateTimeField(default=timezone.now)


class ResumeOnboarding(models.Model):
    """Durable draft, dispatch state, and completion notice for one account."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    phase = models.CharField(max_length=16, default='idle', db_index=True)
    source = models.CharField(max_length=8, blank=True)
    filename = models.CharField(max_length=255, blank=True)
    file_size = models.PositiveIntegerField(null=True)
    content = models.TextField(blank=True)
    draft_id = models.UUIDField(null=True)
    cancelled_submission_id = models.UUIDField(null=True)
    profile_id = models.BigIntegerField(null=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    analysis_event_id = models.UUIDField(null=True, unique=True)
    analysis_execution_id = models.CharField(max_length=100, blank=True)
    next_check_at = models.DateTimeField(null=True, db_index=True)
    terminal_seen_at = models.DateTimeField(null=True)
    lease_until = models.DateTimeField(null=True)
    error = models.CharField(max_length=32, blank=True)
    confirmed_at = models.DateTimeField(null=True)
    reviewed_sections = models.JSONField(default=list, blank=True)
    notice_seen_at = models.DateTimeField(null=True)


class CompanyLogo(models.Model):
    """
    Persistent, frequency-aware store for resolved company logos.

    Layer 2 of the logo cache (Layer 1 = Django cache). Survives process
    restarts and is shared between gunicorn workers.

    The frequency fields (hit_count / last_requested_at) drive the smart
    retention policy enforced by the `cleanup_company_logos` command:
    frequently used logos are kept, old rarely-used rows are evicted.
    """

    class Kind(models.TextChoices):
        DOMAIN = 'domain', 'Domain'
        NAME = 'name', 'Company name'

    class Status(models.TextChoices):
        PENDING = 'pending', 'Pending'
        RESOLVED = 'resolved', 'Resolved'

    lookup_key = models.CharField(max_length=255, unique=True, db_index=True)
    kind = models.CharField(max_length=10, choices=Kind.choices, default=Kind.DOMAIN)
    logo_url = models.TextField(blank=True, default='')
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    hit_count = models.PositiveIntegerField(default=0)
    first_requested_at = models.DateTimeField(default=timezone.now)
    last_requested_at = models.DateTimeField(default=timezone.now)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-hit_count']

    def __str__(self):
        return f'{self.lookup_key} ({self.status})'
