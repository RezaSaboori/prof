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
    input_url = models.URLField(max_length=2048, blank=True)
    status = models.CharField(max_length=20, default='starting')
    execution_id = models.CharField(max_length=100, blank=True)
    message = models.TextField(blank=True)
    supabase_saved = models.BooleanField(null=True)
    acknowledged = models.BooleanField(default=False)
    created_at = models.DateTimeField(default=timezone.now)
    checked_at = models.DateTimeField(null=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [models.UniqueConstraint(
            fields=['user'], condition=models.Q(status__in=['starting', 'running', 'unknown']),
            name='one_active_mentor_run_per_user',
        )]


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
