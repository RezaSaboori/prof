import uuid
from django.db import migrations, models
import django.utils.timezone


class Migration(migrations.Migration):
    dependencies = [('dashboard', '0007_workflow_outcome')]
    operations = [migrations.CreateModel(
        name='EventDelivery',
        fields=[
            ('event_id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
            ('payload', models.JSONField()),
            ('created_at', models.DateTimeField(default=django.utils.timezone.now)),
        ],
    )]
