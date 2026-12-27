from django.db import migrations, models


def keep_existing_applicants(apps, schema_editor):
    User = apps.get_model("accounts", "User")
    Application = apps.get_model("operators", "OperatorApplication")
    db = schema_editor.connection.alias
    applicants = Application.objects.using(db).values("applicant_id")
    User.objects.using(db).filter(
        models.Q(pk__in=applicants) | models.Q(role="operator")
    ).update(operator_signup=True)


class Migration(migrations.Migration):
    dependencies = [("accounts", "0001_initial"), ("operators", "0001_initial")]
    operations = [
        migrations.AddField(
            model_name="user",
            name="operator_signup",
            field=models.BooleanField(default=False, editable=False),
        ),
        migrations.RunPython(keep_existing_applicants, migrations.RunPython.noop),
    ]
