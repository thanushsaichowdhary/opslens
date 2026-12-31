
from app.services.monitor import get_system_metrics
from app.services.health import analyze_health

metrics = get_system_metrics()

result = analyze_health(metrics)

print("OPS LENS HEALTH REPORT")
print(result)
