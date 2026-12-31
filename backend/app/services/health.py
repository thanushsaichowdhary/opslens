
from datetime import datetime, timezone


def get_resource_status(usage):
    if usage > 90:
        return "CRITICAL"
    elif usage > 80:
        return "WARNING"
    else:
        return "HEALTHY"


def analyze_health(metrics):

    resources = {
        "cpu": metrics["cpu_usage"],
        "ram": metrics["ram_usage"],
        "disk": metrics["disk_usage"]
    }

    results = {}
    issues = []
    recommendations = []

    for resource, usage in resources.items():

        if not isinstance(usage, (int, float)) or not 0 <= usage <= 100:
            raise ValueError(f"Invalid {resource} usage: {usage}")

        status = get_resource_status(usage)

        results[resource] = {
            "usage": usage,
            "status": status
        }

        if status == "CRITICAL":
            issues.append(
                f"{resource.upper()} usage is critically high at {usage}%"
            )
        elif status == "WARNING":
            issues.append(
                f"{resource.upper()} usage is high at {usage}%"
            )

        if resource == "cpu" and status == "CRITICAL":
            recommendations.append(
                "Investigate CPU-intensive processes and reduce unnecessary workloads."
            )

        if resource == "ram" and status in ["WARNING", "CRITICAL"]:
            recommendations.append(
                "Check memory-intensive applications and close unnecessary processes."
            )

        if resource == "disk" and status in ["WARNING", "CRITICAL"]:
            recommendations.append(
                "Check disk usage, identify large files, and free up storage space."
            )

    statuses = [
        result["status"]
        for result in results.values()
    ]

    if "CRITICAL" in statuses:
        overall_status = "CRITICAL"
    elif "WARNING" in statuses:
        overall_status = "WARNING"
    else:
        overall_status = "HEALTHY"

    return {
        "hostname": metrics["hostname"],
        "overall_status": overall_status,
        "resources": results,
        "issues": issues,
        "recommendations": recommendations,
        "checked_at": datetime.now(timezone.utc).isoformat()
    }
