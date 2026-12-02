module.exports = {
  apps: [
    {
      name: "cuotiben",
      cwd: "/srv/cuotiben",
      script: "npm",
      args: "run start",
      env: {
        NODE_ENV: "production",
        PORT: 8787,
        HOST: "127.0.0.1"
      },
      max_memory_restart: "400M",
      autorestart: true,
      time: true,
      out_file: "/var/log/cuotiben/out.log",
      error_file: "/var/log/cuotiben/error.log",
      merge_logs: true
    }
  ]
};
